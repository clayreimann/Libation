import type { Book } from "./api/types";
import { parse, type Match } from "./query";
import type { Scope } from "./route";
import type { SortState } from "./sort";

const scopeMatch: Record<Scope, Match | null> = {
  all: null,
  "not-downloaded": (b) => b.bookStatus !== "Liberated" && b.bookStatus !== "Error" && !b.absentFromLastScan,
  downloaded: (b) => b.bookStatus === "Liberated",
  "needs-attention": (b) => b.bookStatus === "Error",
  unavailable: (b) => b.absentFromLastScan && b.bookStatus !== "Liberated",
  series: (b) => b.series.some((s) => s.name.trim()),
  podcasts: (b) => b.isPodcastEpisode,
  plus: (b) => b.isAudiblePlus,
  trash: null,
};

export const isNotDownloaded: Match = scopeMatch["not-downloaded"]!;

export interface Filter {
  scope: Scope;
  hideEpisodes: boolean;
  /** The search box's text. */
  query: string;
}

export function filterBooks(books: readonly Book[], { scope, hideEpisodes, query }: Filter): readonly Book[] {
  const tests = [scopeMatch[scope], hideEpisodes && scope !== "podcasts" ? (b: Book) => !b.isPodcastEpisode : null, parse(query)].filter((m) => m !== null);
  return tests.length ? books.filter((b) => tests.every((t) => t(b))) : books;
}

type SortValue = string | number | null;
const cmp = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);
const upper = (s: string | null | undefined) => s?.toUpperCase() ?? null;
const fullTitle = (b: Book) => (b.subtitle ? `${b.title}: ${b.subtitle}` : b.title).toUpperCase();
const statusRank: Record<string, number> = { NotLiberated: 0, Liberated: 1, Error: 2, PartialDownload: 3 };

const sortValue: Record<SortState["key"], (b: Book) => SortValue> = {
  title: fullTitle,
  author: (b) => upper(b.authors[0]),
  narrator: (b) => upper(b.narrators[0]),
  series: (b) => upper(b.series[0]?.name),
  length: (b) => b.lengthInMinutes,
  purchaseDate: (b) => b.dateAdded,
  added: (b) => b.dateAdded,
  status: (b) => statusRank[b.bookStatus] ?? 0,
  rating: (b) => b.productRating.overall,
  lastDownload: (b) => b.lastDownloaded ?? null,
};

/** The daemon's order (LibrarySorting.cs): newest first unless sorted, books without a value last either way, ties by title. */
export function sortBooks(books: readonly Book[], sort: SortState | null): Book[] {
  if (!sort) return [...books].sort((a, b) => cmp(b.dateAdded, a.dateAdded) || cmp(a.asin, b.asin));
  const value = sortValue[sort.key];
  const sign = sort.dir === "asc" ? 1 : -1;
  return books
    .map((b) => ({ b, v: value(b), i: sort.key === "series" ? (b.series[0]?.index ?? 0) : 0, t: fullTitle(b) }))
    .sort((x, y) => {
      if (x.v === null || y.v === null) {
        if (x.v !== y.v) return x.v === null ? 1 : -1;
      } else {
        const c = cmp(x.v, y.v);
        if (c) return sign * c;
      }
      return sign * cmp(x.i, y.i) || cmp(x.t, y.t) || cmp(x.b.asin, y.b.asin);
    })
    .map((x) => x.b);
}
