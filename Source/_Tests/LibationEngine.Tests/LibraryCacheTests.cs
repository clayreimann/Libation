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
	public async Task Whole_library_lists_parents_apart_and_the_trash_by_itself()
	{
		AddBook("B0PARENT001", ContentType.Parent);
		AddBook("B0TRASHED01");
		await data.SetTrash("B0TRASHED01", true);

		var library = data.GetWholeLibrary();
		CollectionAssert.AreEqual(new[] { "B0FIRST0001" }, library.Books.Select(b => b.Asin).ToArray());
		CollectionAssert.AreEqual(new[] { "B0PARENT001" }, library.Parents.Select(b => b.Asin).ToArray());

		var trash = data.GetWholeLibrary(trash: true);
		CollectionAssert.AreEqual(new[] { "B0TRASHED01" }, trash.Books.Select(b => b.Asin).ToArray());
		CollectionAssert.AreEqual(new[] { "B0PARENT001" }, trash.Parents.Select(b => b.Asin).ToArray());
	}

	[TestMethod]
	public void Export_keeps_the_given_order_and_skips_unknown_books()
	{
		AddBook("B0SECOND002");
		var path = data.ExportBooks(ExportFormat.Json, ["B0SECOND002", "B0NOSUCH", "B0FIRST0001"]);
		var text = File.ReadAllText(path);
		File.Delete(path);

		Assert.IsGreaterThan(0, text.IndexOf("B0SECOND002", StringComparison.Ordinal));
		Assert.IsGreaterThan(text.IndexOf("B0SECOND002", StringComparison.Ordinal), text.IndexOf("B0FIRST0001", StringComparison.Ordinal));
	}

	[TestMethod]
	public async Task Bulk_edits_are_searchable_at_once_without_a_full_reindex()
	{
		string[] asins = [.. Enumerable.Range(1, 40).Select(i => $"B0BULK{i:0000}")];
		foreach (var asin in asins)
			AddBook(asin);
		SearchEngineCommands.FullReIndex();

		// what the app's startup does
		EventHandler<IEnumerable<LibraryBook>> index = (_, books) => SearchEngineCommands.OnBookUserDefinedItemCommitted(books);
		LibraryCommands.BookUserDefinedItemCommitted += index;
		try
		{
			await data.BulkSetTags(asins, new TagEdit("shelved", null, null));
			await data.BulkSetBookStatus(asins, LiberatedStatus.Liberated);
		}
		finally
		{
			LibraryCommands.BookUserDefinedItemCommitted -= index;
		}

		Assert.AreEqual(40, data.GetLibraryAsins("tags:shelved").Total);
		Assert.AreEqual(40, data.GetLibraryAsins("shelved").Total, "found without naming the field");
		Assert.AreEqual(40, data.GetLibraryAsins("IsLiberated").Total);
		Assert.AreEqual(1, data.GetLibraryAsins("-IsLiberated").Total);
		Assert.AreEqual(1, data.GetLibraryAsins("title:B0BULK0007").Total, "the rest of the book is kept");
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
