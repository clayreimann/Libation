using Dinah.Core;
using System.Text.Json;
using ApplicationServices;
using LibationEngine.Contracts;
using Serilog;

namespace LibationEngine;

public sealed record ActivityEntry(long Id, DateTimeOffset At, string Kind, JobLogLevel Level, string Message);

public static class ActivityKinds
{
	public const string Daemon = "daemon", Scan = "scan", Liberate = "liberate", Book = "book", Account = "account", Queue = "queue";

	public static readonly string[] All = [Daemon, Scan, Liberate, Book, Account, Queue];
}

/// <summary>
/// What the daemon did, in a few words per step: starts, scans and how each account fared, liberate runs and each
/// book they finished, sign-in problems and queue holds. Kept to the newest <see cref="MaxEntries"/> and saved to a
/// file after each entry, so a restart keeps it.
/// </summary>
public sealed class ActivityLog
{
	public const int MaxEntries = 500;
	public const string FileName = "libationd-activity.json";

	private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

	private readonly object gate = new();
	private readonly LinkedList<ActivityEntry> entries = new();
	private readonly string? path;
	private readonly TimeProvider time;
	private readonly Func<string, string> accountLabel;
	private long lastId;

	private DateTimeOffset? scanStarted;
	private List<AccountScanOutcome>? scanAccounts;
	private (int Finished, int Failed, int Cancelled)? liberate;

	/// <param name="path">File to keep the entries in; null keeps them in memory only.</param>
	/// <param name="accountLabel">Turns an account id into a name safe to show and save; defaults to the id.</param>
	public ActivityLog(string? path = null, TimeProvider? time = null, Func<string, string>? accountLabel = null)
	{
		this.path = path;
		this.time = time ?? TimeProvider.System;
		this.accountLabel = accountLabel ?? (id => id);
		StartedAt = this.time.GetUtcNow();
		Load();
	}

	public DateTimeOffset StartedAt { get; }

	/// <summary>Raised after each entry is added, outside the lock.</summary>
	public event Action<ActivityEntry>? Added;

	/// <summary>Entries newest first, at most <paramref name="limit"/>, optionally of one kind.</summary>
	public IReadOnlyList<ActivityEntry> Snapshot(int limit = MaxEntries, string? kind = null)
	{
		lock (gate)
			return entries.Reverse().Where(e => kind is null || e.Kind == kind).Take(limit).ToList();
	}

	public ActivityEntry Add(string kind, JobLogLevel level, string message)
	{
		ActivityEntry entry;
		lock (gate)
		{
			entry = new(++lastId, time.GetUtcNow(), kind, level, LogRedactor.Redact(message));
			entries.AddLast(entry);
			while (entries.Count > MaxEntries)
				entries.RemoveFirst();
			Save();
		}
		Added?.Invoke(entry);
		return entry;
	}

	public void DaemonStarted(string? version)
		=> Add(ActivityKinds.Daemon, JobLogLevel.Info, version is null ? "libationd started" : $"libationd {version} started");

	public void DaemonStopping() => Add(ActivityKinds.Daemon, JobLogLevel.Info, "libationd stopping");

	public void Reconciled(int exitCode)
	{
		if (exitCode == 0)
			Add(ActivityKinds.Daemon, JobLogLevel.Info, "Start-up reconcile finished: books found on disk are marked downloaded");
		else
			Add(ActivityKinds.Daemon, JobLogLevel.Error, $"Start-up reconcile failed (exit code {exitCode}); libationd is stopping");
	}

	/// <summary>How each account fared in the scan that is running; summarized when it finishes.</summary>
	public void AccountsScanned(IReadOnlyList<AccountScanOutcome> outcomes)
	{
		lock (gate)
			(scanAccounts ??= []).AddRange(outcomes);

		foreach (var failed in outcomes.Where(o => !o.Succeeded))
			Add(ActivityKinds.Account, failed.NeedsLogin ? JobLogLevel.Warning : JobLogLevel.Error,
				$"{Name(failed.Label, failed.Locale)} was not scanned: " + (failed.NeedsLogin ? "Audible needs it to sign in again" : failed.Error ?? "the scan failed"));
	}

	/// <summary>Turns the events the daemon publishes into entries; events that say nothing new are ignored.</summary>
	public void Observe(EngineEvent evt)
	{
		try
		{
			switch (evt)
			{
				case StateChanged { State: "reconciling" }:
					Add(ActivityKinds.Daemon, JobLogLevel.Info, "Start-up reconcile started: scanning and checking which books are already on disk");
					break;
				case ScanStarted:
					lock (gate)
					{
						scanStarted = time.GetUtcNow();
						scanAccounts = null;
					}
					Add(ActivityKinds.Scan, JobLogLevel.Info, "Library scan started");
					break;
				case ScanFinished finished:
					ScanDone(finished.ExitCode);
					break;
				case LiberateStarted:
					lock (gate)
						liberate = (0, 0, 0);
					Add(ActivityKinds.Liberate, JobLogLevel.Info, "Looking for books to download");
					break;
				case LiberateFinished finished:
					LiberateDone(finished.ExitCode);
					break;
				case BookFinished book:
					BookDone(book);
					break;
				case AccountNeedsLogin needs:
					Add(ActivityKinds.Account, JobLogLevel.Warning, $"{accountLabel(needs.AccountId)} needs to sign in again");
					break;
				case AccountSignedIn signedIn:
					Add(ActivityKinds.Account, JobLogLevel.Info, $"{Name(accountLabel(signedIn.AccountId), signedIn.Locale)} is signed in");
					break;
				case QueuePaused paused:
					Add(ActivityKinds.Queue, JobLogLevel.Warning, $"Queue is waiting for a decision: {Words(paused.Pause.Reason)}");
					break;
				case QueueWaiting waiting:
					Add(ActivityKinds.Queue, JobLogLevel.Warning, $"Queue is waiting: {Words(waiting.Wait.Reason)}");
					break;
				case QueueDispatchPaused:
					Add(ActivityKinds.Queue, JobLogLevel.Info, "Queue paused");
					break;
				case QueueDispatchResumed:
					Add(ActivityKinds.Queue, JobLogLevel.Info, "Queue resumed");
					break;
			}
		}
		catch (Exception ex)
		{
			Log.Logger.Warning(ex, "Could not record activity for {Event}", evt.GetType().Name);
		}
	}

	private void ScanDone(int exitCode)
	{
		List<AccountScanOutcome>? accounts;
		DateTimeOffset? started;
		lock (gate)
		{
			(accounts, started, scanAccounts, scanStarted) = (scanAccounts, scanStarted, null, null);
		}

		var took = started is { } s ? $" in {Duration(time.GetUtcNow() - s)}" : "";
		var scanned = accounts?.Count(a => a.Succeeded) ?? 0;
		var books = accounts?.Where(a => a.Succeeded).Sum(a => a.ItemCount) ?? 0;
		var counts = accounts is { Count: > 0 }
			? $": {scanned} of {accounts.Count} account{(accounts.Count == 1 ? "" : "s")} scanned, {books} book{(books == 1 ? "" : "s")} read"
			: "";

		if (exitCode == 0)
			Add(ActivityKinds.Scan, JobLogLevel.Info, $"Library scan finished{took}{counts}");
		else if (exitCode == CycleScheduler.ScanPartlyFailedExitCode)
			Add(ActivityKinds.Scan, JobLogLevel.Warning, $"Library scan partly failed{took}{counts}");
		else
			Add(ActivityKinds.Scan, JobLogLevel.Error, $"Library scan failed (exit code {exitCode}){took}{counts}");
	}

	private void LiberateDone(int exitCode)
	{
		(int Finished, int Failed, int Cancelled) run;
		lock (gate)
		{
			run = liberate ?? (0, 0, 0);
			liberate = null;
		}

		var parts = new List<string>();
		if (run.Finished > 0) parts.Add($"{run.Finished} finished");
		if (run.Failed > 0) parts.Add($"{run.Failed} failed");
		if (run.Cancelled > 0) parts.Add($"{run.Cancelled} cancelled");
		var summary = parts.Count == 0 ? "nothing new to download" : string.Join(", ", parts);

		if (exitCode == 0 && run.Failed == 0)
			Add(ActivityKinds.Liberate, JobLogLevel.Info, $"Liberate finished: {summary}");
		else
			Add(ActivityKinds.Liberate, exitCode == 0 ? JobLogLevel.Warning : JobLogLevel.Error,
				$"Liberate finished{(exitCode == 0 ? "" : $" with exit code {exitCode}")}: {summary}");
	}

	private void BookDone(BookFinished book)
	{
		var outcome = book.Result switch
		{
			"success" or "none" => 0,
			"cancelled" => 2,
			_ => 1
		};
		lock (gate)
			if (liberate is { } run)
				liberate = outcome switch
				{
					0 => run with { Finished = run.Finished + 1 },
					1 => run with { Failed = run.Failed + 1 },
					_ => run with { Cancelled = run.Cancelled + 1 }
				};

		switch (outcome)
		{
			case 0:
				Add(ActivityKinds.Book, JobLogLevel.Info, $"Finished {book.Title}");
				break;
			case 2:
				Add(ActivityKinds.Book, JobLogLevel.Info, $"Cancelled {book.Title}");
				break;
			default:
				Add(ActivityKinds.Book, book.Result == "awaitingDecision" ? JobLogLevel.Warning : JobLogLevel.Error, $"{book.Title}: {Words(book.Result)}");
				break;
		}
	}

	private static string Name(string label, string? locale) => string.IsNullOrWhiteSpace(locale) ? label : $"{label} ({locale})";

	/// <summary>licenseDeniedThrottled → "license denied throttled".</summary>
	internal static string Words(string camel)
		=> string.Concat(camel.Select((c, i) => char.IsUpper(c) && i > 0 ? " " + char.ToLowerInvariant(c) : char.ToLowerInvariant(c).ToString()));

	internal static string Duration(TimeSpan span)
		=> span.TotalSeconds < 1 ? "under a second"
		: span.TotalMinutes < 1 ? $"{(int)span.TotalSeconds}s"
		: span.TotalHours < 1 ? $"{(int)span.TotalMinutes}m {span.Seconds}s"
		: $"{(int)span.TotalHours}h {span.Minutes}m";

	private void Load()
	{
		if (path is null || !File.Exists(path))
			return;
		try
		{
			var saved = JsonSerializer.Deserialize<List<ActivityEntry>>(File.ReadAllText(path), Json) ?? [];
			foreach (var entry in saved.OrderBy(e => e.Id).TakeLast(MaxEntries))
				entries.AddLast(entry);
			lastId = entries.Last?.Value.Id ?? 0;
		}
		catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
		{
			Log.Logger.Warning(ex, "Could not read the activity log {Path}; starting a new one", path);
		}
	}

	private void Save()
	{
		if (path is null)
			return;
		try
		{
			var temp = path + ".tmp";
			File.WriteAllText(temp, JsonSerializer.Serialize(entries, Json));
			File.Move(temp, path, overwrite: true);
		}
		catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
		{
			Log.Logger.Warning(ex, "Could not save the activity log {Path}", path);
		}
	}
}

public static class ActivityMapper
{
	public static ActivityEntryDto ToDto(ActivityEntry e) => new(e.Id, e.At, e.Kind, QueueMapper.Name(e.Level), e.Message);

	public static DaemonLogLineDto ToDto(DaemonLogLine l) => new(l.Id, l.At, QueueMapper.Name(l.Level), l.Message);

	public static AccountScanDto ToDto(AccountScanMetric m)
		=> new(m.Account, string.IsNullOrEmpty(m.Locale) ? null : m.Locale, m.Succeeded, m.NeedsLogin,
			m.LastRunTimestamp > 0 ? DateTimeOffset.FromUnixTimeSeconds(m.LastRunTimestamp) : null,
			m.LastSuccessTimestamp > 0 ? DateTimeOffset.FromUnixTimeSeconds(m.LastSuccessTimestamp) : null);

	/// <summary>A name for the account that is safe to show and save: its nickname, or its masked login.</summary>
	public static string AccountLabel(IEnumerable<AccountDto> accounts, string accountId)
	{
		var name = accounts.FirstOrDefault(a => string.Equals(a.AccountId, accountId, StringComparison.OrdinalIgnoreCase))?.AccountName;
		return string.IsNullOrWhiteSpace(name) || name.Contains(accountId, StringComparison.OrdinalIgnoreCase)
			? accountId.ToMask()
			: name;
	}
}
