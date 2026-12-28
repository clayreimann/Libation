/** Mirrors SearchSyntaxDialog; names from SearchEngine.FieldIndexRules. */
export interface FieldGroup {
  title: string;
  usage: string;
  fields: string[];
}

export const fieldGroups: FieldGroup[] = [
  {
    title: "Text",
    usage: 'title:oz\ntitle:"wizard of oz"',
    fields: [
      "Title", "Author", "Authors", "AuthorNames", "Narrator", "Narrators", "NarratorNames", "Publisher", "Series", "SeriesNames",
      "SeriesId", "Category", "Categories", "CategoryId", "Tags", "Locale", "Region", "Account", "Email", "Codec", "DownloadedCodec",
    ],
  },
  {
    title: "Numbers and dates",
    usage: "length:[1 TO 100]\nlength:60\ndatepublished:[20200101 TO 20231231]",
    fields: [
      "Length", "Minutes", "Hours", "Rating", "ProductRating", "UserRating", "MyRating", "DatePublished", "DateAdded",
      "LastDownloaded", "Bitrate", "SampleRate",
    ],
  },
  {
    title: "Yes/no",
    usage: "-IsRated",
    fields: [
      "IsLiberated", "LiberatedError", "HasPDF", "IsRated", "IsAuthorNarrated", "Abridged", "Spatial", "Podcast", "Episode",
      "Absent", "IsInSeries", "HasSubtitle", "TitleHasColon", "Finished", "AudiblePlus",
    ],
  },
  { title: "ID", usage: "id:B015D78L0U", fields: ["Id", "ASIN", "ProductId"] },
];

/** Every name of a yes/no field: on its own such a word means the field. Mirrors SearchEngine.FieldIndexRules. */
export const boolFieldNames = [
  "HasDownloads", "HasDownload", "Downloads", "Download", "HasPDFs", "HasPDF", "PDFs", "PDF", "IsRated", "Rated", "IsAuthorNarrated", "AuthorNarrated",
  "IsAbridged", "Abridged", "IsSpatial", "Spatial", "IsLiberated", "Liberated", "LiberatedError", "Podcast", "Podcasts", "IsPodcast", "Episode",
  "Episodes", "IsEpisode", "AbsentFromLastScan", "Absent", "IsInSeries", "InSeries", "HasSubtitle", "HasSubtitles", "TitleHasColon", "ColonInTitle",
  "IsFinished", "Finished", "IsAudiblePlus", "AudiblePlus", "Plus",
];

/** Fields offered while typing, one name each. */
export const fieldHints: { name: string; hint: string; yesNo?: true }[] = [
  { name: "author", hint: "by author" },
  { name: "narrator", hint: "by narrator" },
  { name: "series", hint: "by series" },
  { name: "title", hint: "words in the title" },
  { name: "tags", hint: "by tag" },
  { name: "category", hint: "by category" },
  { name: "publisher", hint: "by publisher" },
  { name: "length", hint: "minutes, e.g. [60 TO 300]" },
  { name: "rating", hint: "stars, e.g. [4 TO 5]" },
  { name: "myRating", hint: "your stars, e.g. [4 TO 5]" },
  { name: "dateAdded", hint: "e.g. [20250101 TO 20251231]" },
  { name: "datePublished", hint: "e.g. [20200101 TO 20231231]" },
  { name: "lastDownloaded", hint: "e.g. [20250101 TO 20251231]" },
  { name: "account", hint: "by Audible account" },
  { name: "region", hint: "by marketplace, e.g. us" },
  { name: "IsLiberated", hint: "downloaded", yesNo: true },
  { name: "LiberatedError", hint: "failed to download", yesNo: true },
  { name: "Absent", hint: "missing from the last scan", yesNo: true },
  { name: "HasPDF", hint: "comes with a PDF", yesNo: true },
  { name: "IsRated", hint: "you rated it", yesNo: true },
  { name: "IsFinished", hint: "you finished it", yesNo: true },
  { name: "IsInSeries", hint: "part of a series", yesNo: true },
  { name: "Podcast", hint: "podcast episodes", yesNo: true },
  { name: "IsAudiblePlus", hint: "from Audible Plus", yesNo: true },
  { name: "IsAbridged", hint: "abridged", yesNo: true },
  { name: "IsSpatial", hint: "spatial audio", yesNo: true },
  { name: "IsAuthorNarrated", hint: "read by its author", yesNo: true },
];

export const syntaxNotes = [
  "Plain words match the start of any word in the title, authors, narrators, series, tags, categories and ID, and all of them must match.",
  "A field matches whole words; end one with * to match its start: author:aus*",
  "Combine with AND, OR, NOT or a leading minus: potter -harry",
  "Search a tag with brackets: [auto_bio] also matches [bio]",
  "A word that is also a field name means the field; use title:absent for the word.",
];
