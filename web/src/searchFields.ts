import type { Book } from "./api/types";

interface FieldBase {
  /** What the search box offers and writes; the daemon and the desktop app know the field by this name too. */
  name: string;
  /** Other names for it, as the desktop app has them. */
  also?: string[];
  /** What it is, in words. */
  hint: string;
}
export interface TextField extends FieldBase {
  kind: "text";
  get: (b: Book) => readonly (string | null | undefined)[];
  /** Not worth suggesting values for. */
  opaque?: true;
}
export interface NumberField extends FieldBase {
  kind: "number";
  get: (b: Book) => number | null;
  presets: { label: string; value: string }[];
}
export interface DateField extends FieldBase {
  kind: "date";
  get: (b: Book) => string | null | undefined;
}
export interface FlagField extends FieldBase {
  kind: "flag";
  get: (b: Book) => boolean;
}
export type Field = TextField | NumberField | DateField | FlagField;

/** "AAC-LC (2ch | 44,100Hz | 128kbps)" */
const format = (b: Book, part: RegExp): string | null => part.exec(b.lastDownloadedFormat ?? "")?.[1]?.replace(/[,.\s\u00a0\u202f]/g, "") ?? null;
const num = (text: string | null) => (text === null ? null : Number(text));

const stars = [
  { label: "4.5 stars or more", value: "[4.5 TO 5]" },
  { label: "4 stars or more", value: "[4 TO 5]" },
  { label: "3 stars or more", value: "[3 TO 5]" },
];

/** Everything the search box can search, most useful first. The names are SearchEngine.FieldIndexRules' own, so a saved filter works in the desktop app too. */
export const fields: readonly Field[] = [
  { kind: "text", name: "author", also: ["authors", "authornames"], hint: "Who wrote it", get: (b) => b.authors },
  { kind: "text", name: "title", hint: "Title or subtitle", get: (b) => [b.title, b.subtitle] },
  { kind: "text", name: "series", also: ["seriesnames"], hint: "Series it belongs to", get: (b) => b.series.map((s) => s.name) },
  { kind: "text", name: "narrator", also: ["narrators", "narratornames"], hint: "Who reads it", get: (b) => b.narrators },
  { kind: "text", name: "tags", hint: "Your tags", get: (b) => b.tags.split(/\s+/) },
  { kind: "text", name: "category", also: ["categories", "categoriesnames"], hint: "Genre", get: (b) => b.allCategories },
  { kind: "text", name: "publisher", hint: "Who published it", get: (b) => [b.publisher] },
  {
    kind: "number", name: "length", also: ["minutes", "lengthinminutes"], hint: "Length in minutes", get: (b) => b.lengthInMinutes,
    presets: [
      { label: "Under 3 hours", value: "[0 TO 179]" },
      { label: "3 to 10 hours", value: "[180 TO 600]" },
      { label: "Over 10 hours", value: "[601 TO 99999]" },
      { label: "Over 20 hours", value: "[1201 TO 99999]" },
    ],
  },
  { kind: "number", name: "rating", also: ["productrating"], hint: "Audible's rating", get: (b) => b.productRating.overall, presets: stars },
  { kind: "number", name: "myRating", also: ["userrating"], hint: "Your rating", get: (b) => b.myRating.overall, presets: stars },
  { kind: "date", name: "dateAdded", hint: "Day it was bought", get: (b) => b.dateAdded },
  { kind: "date", name: "datePublished", hint: "Day it was published", get: (b) => b.datePublished },
  { kind: "date", name: "lastDownloaded", also: ["lastdownload"], hint: "Day it was last downloaded", get: (b) => b.lastDownloaded },
  { kind: "flag", name: "IsLiberated", also: ["liberated"], hint: "Downloaded", get: (b) => b.bookStatus === "Liberated" },
  { kind: "flag", name: "LiberatedError", hint: "Failed to download", get: (b) => b.bookStatus === "Error" },
  { kind: "flag", name: "Absent", also: ["absentfromlastscan"], hint: "Missing from the last scan", get: (b) => b.absentFromLastScan },
  { kind: "flag", name: "HasPDF", also: ["hasdownloads", "hasdownload", "downloads", "download", "haspdfs", "pdfs", "pdf"], hint: "Has a PDF", get: (b) => b.hasPdf },
  { kind: "flag", name: "IsFinished", also: ["finished"], hint: "Finished", get: (b) => b.isFinished },
  { kind: "flag", name: "IsRated", also: ["rated"], hint: "Rated by you", get: (b) => b.myRating.overall > 0 },
  { kind: "flag", name: "IsInSeries", also: ["inseries"], hint: "Part of a series", get: (b) => b.series.some((s) => s.name.trim()) },
  { kind: "flag", name: "Podcast", also: ["podcasts", "ispodcast", "episode", "episodes", "isepisode"], hint: "Podcast episode", get: (b) => b.isPodcastEpisode },
  { kind: "flag", name: "IsAudiblePlus", also: ["audibleplus", "plus"], hint: "From Audible Plus", get: (b) => b.isAudiblePlus },
  { kind: "flag", name: "IsAbridged", also: ["abridged"], hint: "Abridged", get: (b) => b.isAbridged },
  { kind: "flag", name: "IsSpatial", also: ["spatial"], hint: "Spatial audio", get: (b) => b.isSpatial },
  { kind: "flag", name: "IsAuthorNarrated", also: ["authornarrated"], hint: "Read by its author", get: (b) => b.authors.some((a) => b.narrators.includes(a)) },
  { kind: "flag", name: "HasSubtitle", also: ["hassubtitles"], hint: "Has a subtitle", get: (b) => !!b.subtitle?.trim() },
  { kind: "flag", name: "TitleHasColon", also: ["colonintitle"], hint: "Title has a colon", get: (b) => b.title.includes(":") },
  { kind: "text", name: "account", also: ["email"], hint: "Audible account", get: (b) => [b.account] },
  { kind: "text", name: "region", also: ["locale"], hint: "Audible marketplace", get: (b) => [b.locale] },
  { kind: "text", name: "codec", also: ["downloadedcodec"], hint: "Codec of the download", get: (b) => [format(b, /^([\w-]+) \(/)] },
  { kind: "number", name: "bitrate", also: ["downloadedbitrate"], hint: "Bitrate of the download, in kbps", get: (b) => num(format(b, /(\d+)kbps/)), presets: [] },
  { kind: "number", name: "sampleRate", also: ["downloadedsamplerate"], hint: "Sample rate of the download, in Hz", get: (b) => num(format(b, /\| ([\d.,\s]+)Hz/)), presets: [] },
  { kind: "number", name: "hours", hint: "Length in whole hours", get: (b) => Math.floor(b.lengthInMinutes / 60), presets: [] },
  { kind: "text", name: "ASIN", also: ["id", "productid", "audibleproductid"], hint: "Audible's ID", get: (b) => [b.asin], opaque: true },
  { kind: "text", name: "SeriesId", hint: "Audible's ID of a series", get: (b) => b.series.map((s) => s.asin), opaque: true },
];

const byName = new Map(fields.flatMap((f) => [f.name.toLowerCase(), ...(f.also ?? [])].map((n) => [n, f] as const)));

export const fieldNamed = (name: string): Field | undefined => byName.get(name.toLowerCase());
export const textFieldNamed = (name: string): TextField => byName.get(name) as TextField;

/** What words without a field name are looked for in. */
export const wordFields: readonly TextField[] = ["title", "author", "narrator", "series", "tags", "category", "publisher", "asin"].map(textFieldNamed);
