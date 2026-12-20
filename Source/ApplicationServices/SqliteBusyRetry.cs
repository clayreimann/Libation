using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Serilog;
using System;
using System.Threading;

namespace ApplicationServices;

/// <summary>Retries a write that failed because another connection held the SQLite database.</summary>
public static class SqliteBusyRetry
{
	public const int DefaultAttempts = 5;

	private const int SQLITE_BUSY = 5;
	private const int SQLITE_LOCKED = 6;

	public static bool IsBusy(Exception? ex)
	{
		if (ex is not (DbUpdateException or SqliteException))
			return false;
		var sqlite = ex as SqliteException ?? ex.InnerException as SqliteException ?? ex.GetBaseException() as SqliteException;
		return sqlite?.SqliteErrorCode is SQLITE_BUSY or SQLITE_LOCKED;
	}

	/// <summary>250ms, 500ms, 1s, 2s for retries 1 to 4.</summary>
	public static TimeSpan DefaultDelay(int retry) => TimeSpan.FromMilliseconds(250 * Math.Pow(2, retry - 1));

	public static T Execute<T>(Func<T> operation, int attempts = DefaultAttempts, Func<int, TimeSpan>? delay = null)
	{
		delay ??= DefaultDelay;
		for (var attempt = 1; ; attempt++)
		{
			try
			{
				return operation();
			}
			catch (Exception ex) when (attempt < attempts && IsBusy(ex))
			{
				var wait = delay(attempt);
				Log.Logger.Warning("SQLite database is busy; retrying in {Delay}ms (retry {Retry} of {Retries})", wait.TotalMilliseconds, attempt, attempts - 1);
				Thread.Sleep(wait);
			}
		}
	}
}
