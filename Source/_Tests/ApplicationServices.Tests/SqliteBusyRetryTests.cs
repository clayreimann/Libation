using ApplicationServices;
using AssertionHelper;
using DataLayer;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using System;
using System.IO;

namespace SqliteBusyRetryTests;

[TestClass]
public class SqliteBusyRetryTests
{
	private static readonly Func<int, TimeSpan> NoDelay = _ => TimeSpan.Zero;

	[TestMethod]
	[DataRow(5)]
	[DataRow(6)]
	public void Busy_and_locked_are_retried(int code)
	{
		var sqlite = new SqliteException("busy", code);
		SqliteBusyRetry.IsBusy(sqlite).Should().BeTrue();
		SqliteBusyRetry.IsBusy(new DbUpdateException("save", sqlite)).Should().BeTrue();
	}

	[TestMethod]
	public void Other_errors_are_not_retried()
	{
		SqliteBusyRetry.IsBusy(new SqliteException("constraint", 19)).Should().BeFalse();
		SqliteBusyRetry.IsBusy(new DbUpdateException("save", new SqliteException("constraint", 19))).Should().BeFalse();
		SqliteBusyRetry.IsBusy(new DbUpdateException("save", new InvalidOperationException())).Should().BeFalse();
		SqliteBusyRetry.IsBusy(new InvalidOperationException("x", new SqliteException("busy", 5))).Should().BeFalse();
		SqliteBusyRetry.IsBusy(null).Should().BeFalse();
	}

	[TestMethod]
	public void Retries_then_succeeds()
	{
		var calls = 0;
		var result = SqliteBusyRetry.Execute(() =>
		{
			if (++calls < 3)
				throw new DbUpdateException("save", new SqliteException("busy", 5));
			return 7;
		}, delay: NoDelay);

		result.Should().Be(7);
		calls.Should().Be(3);
	}

	[TestMethod]
	public void Rethrows_after_exhausting_attempts()
	{
		var calls = 0;
		var thrown = Assert.ThrowsExactly<DbUpdateException>(() => SqliteBusyRetry.Execute<int>(() =>
		{
			calls++;
			throw new DbUpdateException("save", new SqliteException("locked", 6));
		}, attempts: 4, delay: NoDelay));

		calls.Should().Be(4);
		thrown.Message.Should().Be("save");
	}

	[TestMethod]
	public void Non_busy_errors_are_not_retried()
	{
		var calls = 0;
		Assert.ThrowsExactly<InvalidOperationException>(() => SqliteBusyRetry.Execute<int>(() =>
		{
			calls++;
			throw new InvalidOperationException();
		}, delay: NoDelay));

		calls.Should().Be(1);
	}

	[TestMethod]
	public void Delays_double_from_250ms()
	{
		SqliteBusyRetry.DefaultDelay(1).Should().Be(TimeSpan.FromMilliseconds(250));
		SqliteBusyRetry.DefaultDelay(4).Should().Be(TimeSpan.FromSeconds(2));
	}

	[TestMethod]
	public void Write_ahead_log_is_enabled_on_a_sqlite_file()
	{
		var path = Path.Combine(Path.GetTempPath(), $"libation-wal-{Guid.NewGuid():N}.db");
		try
		{
			using var context = LibationContextFactory.CreateSqlite($"Data Source={path};Pooling=False;");
			DbContexts.TryEnableWriteAheadLog(context).Should().Be("wal");
		}
		finally
		{
			SqliteConnection.ClearAllPools();
			foreach (var file in new[] { path, path + "-wal", path + "-shm" })
				File.Delete(file);
		}
	}
}
