using System.Collections.Frozen;
using ApplicationServices;
using DataLayer;
using LibationFileManager;

namespace LibationEngine;

/// <summary>
/// The library (trash excluded) as last read from the database, shared by every read-only request.
/// Callers must not modify the books or pass them to anything that does; load fresh ones for that.
/// </summary>
internal sealed class LibrarySnapshot(List<LibraryBook> withParents)
{
	public IReadOnlyList<LibraryBook> WithParents { get; } = withParents;
	public IReadOnlyList<LibraryBook> Books { get; } = withParents.Where(lb => !lb.Book.IsEpisodeParent()).ToList();

	private readonly FrozenDictionary<string, LibraryBook> byAsin = withParents
		.GroupBy(lb => lb.Book.AudibleProductId, StringComparer.Ordinal)
		.ToFrozenDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);

	public LibraryBook? Find(string asin) => byAsin.GetValueOrDefault(asin);
}

/// <summary>
/// Keeps one <see cref="LibrarySnapshot"/> until the SQLite files change, so writes by any process are noticed.
/// PostgreSQL has no such cheap check, so there every call reads the database.
/// </summary>
internal static class LibraryCache
{
	/// <summary>A write this recent may share its file time with the next one, so what was read is not reused.</summary>
	private static readonly TimeSpan Unsettled = TimeSpan.FromMilliseconds(100);

	private static readonly Lock Gate = new();
	private static LibrarySnapshot? snapshot;
	private static FileStamp stamp;

	private readonly record struct FileStamp(string Path, DateTime DbTime, long DbLength, DateTime WalTime, long WalLength)
	{
		public DateTime Newest => DbTime > WalTime ? DbTime : WalTime;

		public static FileStamp Read(string path)
		{
			var db = new FileInfo(path);
			// readers create and delete an empty write-ahead log, which is not a change
			var wal = new FileInfo(path + "-wal");
			var hasWal = wal.Exists && wal.Length > 0;
			return new(path, db.Exists ? db.LastWriteTimeUtc : default, db.Exists ? db.Length : 0, hasWal ? wal.LastWriteTimeUtc : default, hasWal ? wal.Length : 0);
		}
	}

	public static LibrarySnapshot Get()
	{
		if (!string.IsNullOrEmpty(Configuration.Instance.PostgresqlConnectionString))
			return Load();

		// one loader: concurrent requests after a change wait for it instead of each reading the whole library
		lock (Gate)
		{
			var now = FileStamp.Read(SqliteStorage.DatabasePath);
			if (snapshot is not null && now == stamp)
				return snapshot;

			var startedAt = DateTime.UtcNow;
			var loaded = Load();
			snapshot = now.DbLength > 0 && now.Newest < startedAt - Unsettled ? loaded : null;
			stamp = now;
			return loaded;
		}
	}

	/// <summary>Loads the library ahead of the first request.</summary>
	public static void Warm()
	{
		try
		{
			Get();
		}
		catch (Exception ex)
		{
			Serilog.Log.Logger.Warning(ex, "Could not load the library ahead of the first request");
		}
	}

	private static LibrarySnapshot Load() => new(DbContexts.GetLibrary_Flat_NoTracking(includeParents: true));
}
