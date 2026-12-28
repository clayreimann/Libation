import type { Book } from "./api/types";
import type { Scope } from "./route";
import { boolFieldNames, fieldGroups } from "./searchSyntax";
import type { SortState } from "./sort";

/** Lower case without accents, apostrophes or punctuation, so "enders cafe" finds "Ender’s Café". */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\p{M}'’‘ʼ]/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const haystacks = new WeakMap<Book, string>();

/** What plain words are looked for in. The leading space and the spaces between words let " wor" mean "starts a word". */
function haystack(b: Book): string {
  let h = haystacks.get(b);
  if (h === undefined) {
    h = ` ${normalize([b.title, b.subtitle, ...b.authors, ...b.narrators, ...b.series.map((s) => s.name), b.tags, ...b.categories, b.asin].join(" | "))}`;
    haystacks.set(b, h);
  }
  return h;
}

/** Written without spaces between words, so a word can start anywhere. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

export type Match = (b: Book) => boolean;

/** Every word must start a word somewhere in the book. */
export function matchWords(text: string): Match {
  const needles = normalize(text)
    .split(" ")
    // it reads as the operator between other words, and all of them must match anyway
    .filter((w, _, all) => w && (w !== "and" || all.length === 1))
    .map((w) => (UNSPACED.test(w) ? w : ` ${w}`));
  return (b) => {
    const h = haystack(b);
    return needles.every((n) => h.includes(n));
  };
}

const boolNames = new Set(boolFieldNames.map((n) => n.toLowerCase()));

const fieldNames = new Set([...boolNames, ...fieldGroups.flatMap((g) => g.fields.map((n) => n.toLowerCase()))]);

/** Whether the words can be matched here; anything with search syntax in it is the daemon's to answer. */
export function isPlain(text: string): boolean {
  if (/[:"[\](){}*?~^\\]|&&|\|\||(^|\s)[-+!]\S/.test(text) || /(^|\s)(AND|OR|NOT)(\s|$)/.test(text)) return false;
  // the daemon reads "or" between words as the operator, whatever its case
  if (/\sor\s/i.test(text)) return false;
  return !text.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((w) => boolNames.has(w));
}

/** Splits at each AND outside quotes and brackets; null when the text is more than a list of conditions. */
function clauses(text: string): string[] | null {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (c === "\\") i++;
    else if (c === '"') quoted = !quoted;
    else if (quoted) continue;
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (depth === 0 && /\s/.test(c)) {
      const word = /^\s+(and|or|not|&&|\|\|)(?=\s)/i.exec(text.slice(i));
      if (!word) continue;
      const op = word[1]!.toUpperCase();
      if (op !== "AND" && op !== "&&") return null;
      parts.push(text.slice(from, i));
      i += word[0].length - 1;
      from = i + 1;
    }
  }
  if (quoted || depth !== 0) return null;
  parts.push(text.slice(from));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Splits at spaces outside quotes and brackets, keeping "title: x" and "- x" whole. */
function terms(clause: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let term = "";
  for (const c of `${clause} `) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && "([{".includes(c)) depth++;
    else if (!quoted && ")]}".includes(c)) depth--;
    if (!quoted && depth === 0 && /\s/.test(c) && !/(^[-+!]|:)$/.test(term)) {
      if (term) out.push(term);
      term = "";
    } else term += c;
  }
  return term.trim() ? [...out, term.trim()] : out;
}

export interface Search {
  /** Plain words, matched here. */
  words: string;
  /** The part with search syntax, answered by the daemon; empty when there is none. */
  syntax: string;
}

/**
 * What to do with the text in the search box. Plain words always narrow the list, also next to syntax, where the
 * daemon alone would take a missing operator as "or". A field name still waiting for its value ("author:") is left out.
 */
export function parseSearch(text: string): Search {
  // "Omnibus: Volume One" is a title
  const titled = text.replace(/([^\s:"]+):(?=\s|$)/g, (all, word: string) => (fieldNames.has(word.replace(/^[-+(]+/, "").toLowerCase()) ? all : `${word} `));
  const q = titled.replace(/(^|\s)(?:AND\s+)?[-+]?[A-Za-z]+:\s*$/, "").replace(/\s+(?:AND|OR|NOT)\s*$/, "").trim();
  if (isPlain(q)) return { words: q, syntax: "" };
  const parts = clauses(q);
  if (!parts) return { words: "", syntax: q };
  const words: string[] = [];
  const syntax: string[] = [];
  for (const part of parts) {
    const rest: string[] = [];
    for (const term of terms(part)) (isPlain(term) ? words : rest).push(term);
    if (rest.length) syntax.push(rest.join(" "));
  }
  return { words: words.join(" "), syntax: syntax.join(" AND ") };
}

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

export interface Filter extends Search {
  scope: Scope;
  hideEpisodes: boolean;
  /** The daemon's answer to `syntax`. */
  hits: ReadonlySet<string> | null;
}

export function filterBooks(books: readonly Book[], f: Filter): readonly Book[] {
  const tests: Match[] = [];
  const inScope = scopeMatch[f.scope];
  if (inScope) tests.push(inScope);
  if (f.hideEpisodes && f.scope !== "podcasts") tests.push((b) => !b.isPodcastEpisode);
  const { hits } = f;
  if (hits) tests.push((b) => hits.has(b.asin));
  if (f.words) tests.push(matchWords(f.words));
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
