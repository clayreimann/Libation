using ApplicationServices;
using LibationEngine.Contracts;
using Microsoft.Extensions.Time.Testing;
using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace LibationEngine.Tests;

[TestClass]
public class ActivityLogTests
{
	private static AccountScanOutcome Outcome(string label, bool ok, bool needsLogin = false, int items = 0)
		=> new($"{label}@example.com", label, "us", ok, needsLogin, items, ok ? null : "Unauthorized");

	[TestMethod]
	public void A_scan_is_summarized_with_each_account_that_failed()
	{
		var time = new FakeTimeProvider(DateTimeOffset.Parse("2026-11-28T10:00:00Z"));
		var log = new ActivityLog(time: time);

		log.Observe(new ScanStarted());
		log.AccountsScanned([Outcome("Main", true, items: 40), Outcome("Orig", false, needsLogin: true)]);
		time.Advance(TimeSpan.FromSeconds(75));
		log.Observe(new ScanFinished(CycleScheduler.ScanPartlyFailedExitCode));

		var entries = log.Snapshot();
		Assert.HasCount(3, entries);
		Assert.AreEqual("Library scan partly failed in 1m 15s: 1 of 2 accounts scanned, 40 books read", entries[0].Message);
		Assert.AreEqual(JobLogLevel.Warning, entries[0].Level);
		Assert.AreEqual("Orig (us) was not scanned: Audible needs it to sign in again", entries[1].Message);
		Assert.AreEqual(ActivityKinds.Account, entries[1].Kind);
		Assert.AreEqual("Library scan started", entries[2].Message);
	}

	[TestMethod]
	public void A_liberate_run_counts_the_books_it_finished()
	{
		var log = new ActivityLog();

		log.Observe(new LiberateStarted());
		log.Observe(new BookFinished("1", "B1", "First", "success", "completed"));
		log.Observe(new BookFinished("2", "B2", "Second", "licenseDeniedThrottled", "failed"));
		log.Observe(new BookFinished("3", "B3", "Third", "cancelled", "cancelled"));
		log.Observe(new LiberateFinished(0));
		log.Observe(new LiberateStarted());
		log.Observe(new LiberateFinished(0));

		var messages = log.Snapshot().Select(e => e.Message).ToList();
		CollectionAssert.AreEqual(new[]
		{
			"Liberate finished: nothing new to download",
			"Looking for books to download",
			"Liberate finished: 1 finished, 1 failed, 1 cancelled",
			"Cancelled Third",
			"Second: license denied throttled",
			"Finished First",
			"Looking for books to download",
		}, messages);
		Assert.AreEqual(JobLogLevel.Warning, log.Snapshot(kind: ActivityKinds.Liberate)[2].Level);
		Assert.AreEqual(JobLogLevel.Error, log.Snapshot(kind: ActivityKinds.Book)[1].Level);
	}

	[TestMethod]
	public void Sign_in_problems_use_the_safe_account_label()
	{
		var log = new ActivityLog(accountLabel: id => ActivityMapper.AccountLabel([new("me@example.com", "me@example.com nick", "us", true, AuthStates.SignedIn, CredentialKinds.Modern, [])], id));

		log.Observe(new AccountNeedsLogin("me@example.com"));

		var message = log.Snapshot().Single().Message;
		Assert.DoesNotContain("me@example.com", message);
		StringAssert.EndsWith(message, "needs to sign in again");
	}

	[TestMethod]
	public void Events_that_say_nothing_new_are_ignored_and_added_entries_are_announced()
	{
		var log = new ActivityLog();
		var announced = new List<ActivityEntry>();
		log.Added += announced.Add;

		log.Observe(new StateChanged("idle"));
		log.Observe(new BookProgress("1", "B1", 50));
		log.Observe(new QueueDispatchPaused());

		Assert.HasCount(1, announced);
		Assert.AreEqual("Queue paused", announced[0].Message);
	}

	[TestMethod]
	public void Entries_survive_a_restart_and_stay_bounded()
	{
		using var dir = new TempDir();
		var path = dir.File(ActivityLog.FileName);

		var first = new ActivityLog(path);
		for (var i = 0; i < ActivityLog.MaxEntries + 5; i++)
			first.Add(ActivityKinds.Daemon, JobLogLevel.Info, $"entry {i}");

		var second = new ActivityLog(path);
		var entries = second.Snapshot();
		Assert.HasCount(ActivityLog.MaxEntries, entries);
		Assert.AreEqual($"entry {ActivityLog.MaxEntries + 4}", entries[0].Message);

		var next = second.Add(ActivityKinds.Daemon, JobLogLevel.Info, "after restart");
		Assert.AreEqual(entries[0].Id + 1, next.Id);
	}

	[TestMethod]
	public void A_corrupt_file_starts_a_new_log()
	{
		using var dir = new TempDir();
		var path = dir.File(ActivityLog.FileName);
		File.WriteAllText(path, "{ not json");

		var log = new ActivityLog(path);
		log.Add(ActivityKinds.Daemon, JobLogLevel.Info, "fresh");

		Assert.AreEqual("fresh", new ActivityLog(path).Snapshot().Single().Message);
	}

	[TestMethod]
	public void Messages_are_redacted()
	{
		var log = new ActivityLog();
		log.Add(ActivityKinds.Daemon, JobLogLevel.Info, "fetched https://example.com/a?token=abc");
		Assert.AreEqual("fetched https://example.com/a", log.Snapshot().Single().Message);
	}
}

[TestClass]
[DoNotParallelize]
public class DaemonLogBufferTests
{
	[TestMethod]
	public void Keeps_information_and_above_redacted_and_bounded()
	{
		var buffer = new DaemonLogBuffer();
		var logger = new Serilog.LoggerConfiguration().MinimumLevel.Verbose().WriteTo.Sink(buffer).CreateLogger();

		logger.Debug("hidden");
		logger.ForContext(Serilog.Core.Constants.SourceContextPropertyName, "Microsoft.AspNetCore.Hosting.Diagnostics").Information("Request starting");
		logger.Information("Scanning {Account}", "Main");
		logger.Error(new InvalidOperationException("boom\nsecond line"), "Failed with password={Password}", "hunter2");

		var lines = buffer.Snapshot();
		Assert.HasCount(2, lines);
		Assert.AreEqual("Scanning Main", lines[0].Message);
		Assert.AreEqual(JobLogLevel.Error, lines[1].Level);
		Assert.DoesNotContain("hunter2", lines[1].Message);
		StringAssert.EndsWith(lines[1].Message, "(InvalidOperationException: boom)");

		for (var i = 0; i < DaemonLogBuffer.MaxLines; i++)
			logger.Warning("line {N}", i);
		Assert.HasCount(DaemonLogBuffer.MaxLines, buffer.Snapshot());
		Assert.AreEqual(2, buffer.Dropped);
		Assert.AreEqual(DaemonLogBuffer.MaxLines + 2, buffer.LastId);
	}

	[TestMethod]
	public void Snapshot_follows_after_an_id_filters_by_level_and_keeps_the_newest()
	{
		var buffer = new DaemonLogBuffer();
		var a = buffer.Add(JobLogLevel.Info, "a", DateTimeOffset.UtcNow);
		buffer.Add(JobLogLevel.Warning, "b", DateTimeOffset.UtcNow);
		buffer.Add(JobLogLevel.Error, "c", DateTimeOffset.UtcNow);
		buffer.Add(JobLogLevel.Info, "d", DateTimeOffset.UtcNow);

		CollectionAssert.AreEqual(new[] { "b", "c", "d" }, buffer.Snapshot(after: a.Id).Select(l => l.Message).ToArray());
		CollectionAssert.AreEqual(new[] { "b", "c" }, buffer.Snapshot(minimum: JobLogLevel.Warning).Select(l => l.Message).ToArray());
		CollectionAssert.AreEqual(new[] { "c", "d" }, buffer.Snapshot(limit: 2).Select(l => l.Message).ToArray());
	}

	[TestMethod]
	public void Install_tees_the_global_logger_and_restores_it()
	{
		var before = Serilog.Log.Logger;
		var buffer = new DaemonLogBuffer();
		using (buffer.Install())
			Serilog.Log.Logger.Information("tee marker {Id}", 7);

		Assert.AreSame(before, Serilog.Log.Logger);
		Assert.IsTrue(buffer.Snapshot().Any(l => l.Message == "tee marker 7"));
	}
}
