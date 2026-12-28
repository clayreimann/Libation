using DataLayer;
using FileLiberator;
using FileManager;
using FileManager.NamingTemplate;
using LibationEngine.Contracts;
using LibationFileManager;
using LibationFileManager.Templates;

namespace LibationEngine;

/// <summary>Renders a naming template as the desktop template editor does.</summary>
public static class TemplatePreview
{
	public const string Folder = "folder", File = "file", ChapterFile = "chapterFile", ChapterTitle = "chapterTitle";

	public static readonly IReadOnlyList<string> Kinds = [Folder, File, ChapterFile, ChapterTitle];

	/// <summary>Uses the sample book when <paramref name="book"/> is null.</summary>
	public static TemplatePreviewDto Render(Configuration config, string kind, string text, LibraryBook? book, string? folderDraft = null)
		=> kind switch
		{
			Folder => RenderPath<Templates.FolderTemplate>(config, text, book, null),
			File => RenderPath<Templates.FileTemplate>(config, text, book, folderDraft),
			ChapterFile => RenderPath<Templates.ChapterFileTemplate>(config, text, book, folderDraft),
			ChapterTitle => RenderName(text, book),
			_ => throw new ArgumentException($"Unknown template kind '{kind}'.", nameof(kind))
		};

	private static TemplatePreviewDto RenderPath<T>(Configuration config, string text, LibraryBook? book, string? folderDraft) where T : Templates, ITemplate, new()
	{
		if (Check<T>(text) is { } invalid)
			return invalid;

		LibraryBookDto? fileDto = book?.ToDto(), folderDto = fileDto;
		if (book is not null && book.Book.IsEpisodeChild() && config.SavePodcastsToParentFolder
			&& book.Book.SeriesLink.SingleOrDefault() is { } series
			&& ApplicationServices.DbContexts.GetLibraryBook_Flat_NoTracking(series.Series.AudibleSeriesId, account: book.Account) is { } parent)
			folderDto = parent.ToDto();

		var baseDir = config.Books ?? Path.GetTempPath();
		var editor = TemplateEditor<T>.CreateFilenameEditor(baseDir, text, folderDto, fileDto);
		editor.SetTemplateText(text);
		var sep = Path.DirectorySeparatorChar;
		var extension = config.DecryptToLossy ? "mp3" : "m4b";
		var folder = folderDraft is null ? editor.GetFolderName()
			: Check<Templates.FolderTemplate>(folderDraft) is null ? DraftFolderName(baseDir, folderDraft, folderDto, fileDto)
			: null;
		var booksDir = editor.BaseDirectory.PathWithoutPrefix;
		var fileName = $"{editor.GetFileName()}.{extension}";
		var preview = folder is null ? null : $"{booksDir}{sep}{folder}{sep}{fileName}";
		return new(true, [], Warnings<T>(text), preview, new(booksDir, folder == "." ? "" : folder, fileName, extension, sep.ToString()));
	}

	private static string? DraftFolderName(LongPath baseDir, string text, LibraryBookDto? folderDto, LibraryBookDto? fileDto)
	{
		var editor = TemplateEditor<Templates.FolderTemplate>.CreateFilenameEditor(baseDir, text, folderDto, fileDto);
		editor.SetTemplateText(text);
		return editor.GetFolderName();
	}

	public static TemplateTagsDto Tags()
	{
		var accepted = new (string Kind, IEnumerable<TagCollection> Collections)[]
		{
			(Folder, Templates.FolderTemplate.TagCollections),
			(File, Templates.FileTemplate.TagCollections),
			(ChapterFile, Templates.ChapterFileTemplate.TagCollections),
			(ChapterTitle, Templates.ChapterTitleTemplate.TagCollections)
		};
		var tags = accepted
			.SelectMany(k => k.Collections.SelectMany(c => c.OfType<TemplateTags>().Select(t => (k.Kind, Tag: t, Conditional: IsConditional(c)))))
			.GroupBy(x => x.Tag.TagName)
			.Select(g => (g.First().Tag, g.First().Conditional, Kinds: g.Select(x => x.Kind).Distinct().ToList()))
			.Select(x => new TemplateTagDto(x.Tag.TagName, x.Tag.Display, x.Tag.DefaultValue, x.Tag.Description, x.Conditional ? "conditional" : GroupOf(x.Tag), x.Kinds))
			.ToList();
		return new(tags, Examples);
	}

	private static bool IsConditional(TagCollection collection)
		=> collection.GetType() is { IsGenericType: true } type && type.GetGenericTypeDefinition() == typeof(ConditionalTagCollection<>);

	private static string GroupOf(TemplateTags tag)
		=> tag.TagName switch
		{
			var n when In(n, TemplateTags.ChCount, TemplateTags.ChTitle, TemplateTags.ChNumber, TemplateTags.ChNumber0) => "chapter",
			var n when In(n, TemplateTags.Series, TemplateTags.FirstSeries, TemplateTags.SeriesNumber) => "series",
			var n when In(n, TemplateTags.Account, TemplateTags.AccountNickname, TemplateTags.Locale) => "account",
			var n when In(n, TemplateTags.Minutes, TemplateTags.Bitrate, TemplateTags.SampleRate, TemplateTags.Channels, TemplateTags.Codec,
				TemplateTags.FileVersion, TemplateTags.LibationVersion, TemplateTags.FileDate) => "audioFile",
			_ => "book"
		};

	private static bool In(string name, params TemplateTags[] tags) => tags.Any(t => t.TagName == name);

	private static readonly IReadOnlyList<TemplateExampleDto> Examples =
	[
		new("Add the series number only when the book has one", "<title short><has series#-> (book <series#>)<-has>", File),
		new("Add a folder level for one account", "<is account nickname[=Family]->family/<-is><title short> [<id>]", Folder),
		new("A folder per account: ! negates a condition", "<is account nickname[=Family]->family<-is><!is account nickname[=Family]->Books<-is>/<title short> [<id>]", Folder)
	];

	private static TemplatePreviewDto RenderName(string text, LibraryBook? book)
	{
		if (Check<Templates.ChapterTitleTemplate>(text) is { } invalid)
			return invalid;
		var editor = TemplateEditor<Templates.ChapterTitleTemplate>.CreateNameEditor(text, book?.ToDto());
		editor.SetTemplateText(text);
		return new(true, [], Warnings<Templates.ChapterTitleTemplate>(text), editor.GetName(), null);
	}

	private static TemplatePreviewDto? Check<T>(string text) where T : Templates, ITemplate, new()
	{
		if (string.IsNullOrWhiteSpace(text))
			return new(false, ["The template must not be empty."], [], null, null);
		Templates.TryGetTemplate<T>(text, out var template);
		return template.IsValid ? null : new(false, template.Errors.ToList(), template.Warnings.ToList(), null, null);
	}

	private static IReadOnlyList<string> Warnings<T>(string text) where T : Templates, ITemplate, new()
	{
		Templates.TryGetTemplate<T>(text, out var template);
		return template.Warnings.ToList();
	}
}
