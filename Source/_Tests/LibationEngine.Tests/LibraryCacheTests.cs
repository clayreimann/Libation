using ApplicationServices;
using DataLayer;
using LibationFileManager;
using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace LibationEngine.Tests;

[TestClass]
[DoNotParallelize]
public class LibraryCacheTests
{
	private string directory = "";
	private string? previousDirectory;
	private readonly DbEngineData data = new();

	[TestInitialize]
	public void Init()
	{
		directory = Path.Combine(Path.GetTempPath(), $"libation-engine-cache-{Guid.NewGuid():N}");
		Directory.CreateDirectory(directory);
		previousDirectory = Environment.GetEnvironmentVariable(LibationFiles.LIBATION_FILES_DIR);
		Environment.SetEnvironmentVariable(LibationFiles.LIBATION_FILES_DIR, directory);
		Configuration.CreateMockInstance();
		AddBook("B0FIRST0001");
	}

	[TestCleanup]
	public void Cleanup()
	{
		Configuration.RestoreSingletonInstance();
		Environment.SetEnvironmentVariable(LibationFiles.LIBATION_FILES_DIR, previousDirectory);
		Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
		try { Directory.Delete(directory, recursive: true); } catch (IOException) { }
	}

	private static void AddBook(string asin, ContentType type = ContentType.Product)
	{
		using var context = DbContexts.GetContext();
		var book = new Book(new AudibleProductId(asin), asin, "", "Description", 600, type, [new Contributor(asin + " author")], [new Contributor(asin + " narrator")], "us");
		context.LibraryBooks.Add(new LibraryBook(book, new DateTime(2020, 1, 1), "acct"));
		context.SaveChanges();
	}

	/// <summary>Makes the last write look old, as it is by the time a person clicks something.</summary>
	private static void Settle() => File.SetLastWriteTimeUtc(SqliteStorage.DatabasePath, DateTime.UtcNow.AddMinutes(-1));

	[TestMethod]
	public void Get_reuses_the_library_until_the_database_changes()
	{
		Settle();
		var first = LibraryCache.Get();
		Assert.AreSame(first, LibraryCache.Get());

		AddBook("B0SECOND002");

		var second = LibraryCache.Get();
		Assert.AreNotSame(first, second);
		CollectionAssert.AreEquivalent(new[] { "B0FIRST0001", "B0SECOND002" }, second.Books.Select(b => b.Book.AudibleProductId).ToArray());
	}

	[TestMethod]
	public void Get_does_not_reuse_what_it_read_right_after_a_write()
	{
		File.SetLastWriteTimeUtc(SqliteStorage.DatabasePath, DateTime.UtcNow.AddMinutes(1));
		Assert.AreNotSame(LibraryCache.Get(), LibraryCache.Get());
	}

	[TestMethod]
	public async Task Edits_show_in_the_next_page()
	{
		Settle();
		Assert.AreEqual("", data.GetLibrary(0, 10).Items[0].Tags);

		await data.SetTags("B0FIRST0001", "scifi");
		Assert.AreEqual("scifi", data.GetLibrary(0, 10).Items[0].Tags);

		await data.SetTrash("B0FIRST0001", true);
		Assert.AreEqual(0, data.GetLibrary(0, 10).Total);
		Assert.AreEqual(0, data.GetBackupCounts().Total);
	}

	[TestMethod]
	public void Podcast_parents_are_kept_apart_from_books()
	{
		AddBook("B0PARENT001", ContentType.Parent);
		Settle();

		var library = LibraryCache.Get();
		CollectionAssert.AreEqual(new[] { "B0FIRST0001" }, library.Books.Select(b => b.Book.AudibleProductId).ToArray());
		Assert.AreEqual(2, library.WithParents.Count);
		Assert.IsNotNull(library.Find("B0PARENT001"));
		Assert.IsNull(library.Find("B0NOSUCH"));
	}
}
