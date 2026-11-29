using Serilog;
using Serilog.Core;
using Serilog.Events;

namespace LibationEngine;

public sealed record DaemonLogLine(long Id, DateTimeOffset At, JobLogLevel Level, string Message);

/// <summary>
/// The daemon's most recent log lines at information and above, redacted on the way in and bounded at
/// <see cref="MaxLines"/>, for the web UI's log view. Everything still goes to the configured sinks as before.
/// </summary>
public sealed class DaemonLogBuffer : ILogEventSink
{
	public const int MaxLines = 2000;

	private readonly object gate = new();
	private readonly Queue<DaemonLogLine> lines = new();
	private long lastId;
	private int dropped;

	public long LastId { get { lock (gate) return lastId; } }

	public int Dropped { get { lock (gate) return dropped; } }

	public void Emit(LogEvent logEvent)
	{
		if (logEvent.Level < LogEventLevel.Information || IsFrameworkChatter(logEvent))
			return;

		var level = logEvent.Level switch
		{
			LogEventLevel.Warning => JobLogLevel.Warning,
			>= LogEventLevel.Error => JobLogLevel.Error,
			_ => JobLogLevel.Info
		};
		string message;
		try
		{
			message = Render(logEvent);
		}
		catch (Exception)
		{
			message = logEvent.MessageTemplate.Text;
		}
		if (logEvent.Exception is { } ex)
			message += $" ({ex.GetType().Name}: {FirstLine(ex.Message)})";
		Add(level, message, logEvent.Timestamp);
	}

	internal DaemonLogLine Add(JobLogLevel level, string message, DateTimeOffset at)
	{
		var redacted = LogRedactor.Redact(message);
		lock (gate)
		{
			var line = new DaemonLogLine(++lastId, at, level, redacted);
			lines.Enqueue(line);
			while (lines.Count > MaxLines)
			{
				lines.Dequeue();
				dropped++;
			}
			return line;
		}
	}

	/// <summary>Lines newer than <paramref name="after"/> at or above <paramref name="minimum"/>, oldest first; at most the newest <paramref name="limit"/>.</summary>
	public IReadOnlyList<DaemonLogLine> Snapshot(long after = 0, int limit = MaxLines, JobLogLevel minimum = JobLogLevel.Info)
	{
		lock (gate)
		{
			var matching = lines.Where(l => l.Id > after && l.Level >= minimum).ToList();
			return matching.Count > limit ? matching[^limit..] : matching;
		}
	}

	/// <summary>
	/// Points <see cref="Log.Logger"/> at a logger that writes to the current one and to this buffer, until disposed.
	/// The current logger keeps its own minimum level and sinks.
	/// </summary>
	public IDisposable Install()
	{
		var previous = Log.Logger;
		var minimum = Enum.GetValues<LogEventLevel>().FirstOrDefault(previous.IsEnabled, LogEventLevel.Information);
		if (minimum > LogEventLevel.Information)
			minimum = LogEventLevel.Information;
		var wrapper = new LoggerConfiguration()
			.MinimumLevel.Is(minimum)
			.WriteTo.Logger(previous)
			.WriteTo.Sink(this)
			.CreateLogger();
		Log.Logger = wrapper;
		return new Restore(previous, wrapper);
	}

	/// <summary>ASP.NET Core logs every request at information; the UI's own polling would crowd out everything else.</summary>
	private static bool IsFrameworkChatter(LogEvent logEvent)
		=> logEvent.Level < LogEventLevel.Warning
			&& logEvent.Properties.TryGetValue(Constants.SourceContextPropertyName, out var source)
			&& source is ScalarValue { Value: string name }
			&& (name.StartsWith("Microsoft.", StringComparison.Ordinal) || name.StartsWith("System.", StringComparison.Ordinal));

	/// <summary>Like <see cref="LogEvent.RenderMessage"/>, but strings are written as they are, not quoted.</summary>
	private static string Render(LogEvent logEvent)
	{
		var text = new StringWriter();
		foreach (var token in logEvent.MessageTemplate.Tokens)
		{
			if (token is Serilog.Parsing.PropertyToken property
				&& logEvent.Properties.TryGetValue(property.PropertyName, out var value)
				&& value is ScalarValue { Value: string raw })
				text.Write(raw);
			else
				token.Render(logEvent.Properties, text);
		}
		return text.ToString();
	}

	private static string FirstLine(string text)
	{
		var end = text.IndexOfAny(['\r', '\n']);
		return end < 0 ? text : text[..end];
	}

	private sealed class Restore(ILogger previous, Logger wrapper) : IDisposable
	{
		private int done;

		public void Dispose()
		{
			if (Interlocked.Exchange(ref done, 1) == 1)
				return;
			if (ReferenceEquals(Log.Logger, wrapper))
				Log.Logger = previous;
		}
	}
}
