import type { Book } from "./api/types";
import { isPlain, normalize } from "./localFilter";
import { fieldHints } from "./searchSyntax";

type ValueKind = "author" | "narrator" | "series" | "tag" | "category";

interface Value {
  text: string;
  /** Normalized, with a space before every word. */
  key: string;
  count: number;
}
export type ValueIndex = Record<ValueKind, Value[]>;

export interface Suggestion {
  kind: ValueKind | "field";
  label: string;
  /** What the field means, or how many books have the value. */
  detail: string;
  /** The whole search box after picking this. */
  text: string;
  /** False when the value is still to be typed. */
  done: boolean;
}

const MAX = 7;
const MAX_FIELDS = 4;

export function buildValueIndex(books: readonly Book[]): ValueIndex {
  const count = (values: (b: Book) => readonly string[]): Value[] => {
    const seen = new Map<string, Value>();
    for (const b of books)
      for (const raw of new Set(values(b))) {
        const text = raw.trim();
        const known = seen.get(text);
        if (known) known.count++;
        else if (text) seen.set(text, { text, key: ` ${normalize(text)}`, count: 1 });
      }
    return [...seen.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
  };
  return {
    author: count((b) => b.authors),
    narrator: count((b) => b.narrators),
    series: count((b) => b.series.map((s) => s.name)),
    tag: count((b) => b.tags.split(/\s+/)),
    category: count((b) => b.categories),
  };
}

const kinds: readonly ValueKind[] = ["author", "series", "narrator", "tag", "category"];

/** Fields whose values can be listed, by every name the daemon knows them by. */
const valueFields: Record<string, ValueKind> = {
  author: "author", authors: "author", authornames: "author",
  narrator: "narrator", narrators: "narrator", narratornames: "narrator",
  series: "series", seriesnames: "series",
  tags: "tag",
  category: "category", categories: "category", categoriesnames: "category",
};

const fieldFor: Record<ValueKind, string> = { author: "author", narrator: "narrator", series: "series", tag: "tags", category: "category" };

const quoted = (value: string) => `"${value.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim()}"`;

/** Values holding every typed word, those that start with them first, then the most used. */
function find(values: readonly Value[], typed: string): Value[] {
  const needle = ` ${normalize(typed)}`;
  if (needle === " ") return [...values];
  const words = needle.trim().split(" ").map((w) => ` ${w}`);
  const found = values.filter((v) => words.every((w) => v.key.includes(w)));
  return [...found.filter((v) => v.key.startsWith(needle)), ...found.filter((v) => !v.key.startsWith(needle))];
}

const books = (n: number) => `${n} ${n === 1 ? "book" : "books"}`;

/** Where the term being typed starts: after the last space, bracket or minus outside quotes. */
function termStart(text: string): number {
  let start = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') inQuotes = !inQuotes;
    else if (!inQuotes && /[\s()]/.test(text.charAt(i))) start = i + 1;
  }
  while (/[-+]/.test(text[start] ?? "")) start++;
  return start;
}

/** Joins a picked term to what comes before it; without an operator the daemon would match either of them. */
function join(before: string, term: string): string {
  const lead = before.trimEnd();
  if (!lead || /[(\-+]$/.test(before) || /(^|[\s(])(AND|OR|NOT)$/i.test(lead)) return before + term;
  return `${lead} AND ${term}`;
}

/** Suggestions for the end of the search text, which is where people type. */
export function suggest(text: string, index: ValueIndex): Suggestion[] {
  const at = termStart(text);
  const before = text.slice(0, at);
  const term = text.slice(at);

  const pick = (kind: ValueKind, v: Value, from: string, field = fieldFor[kind]): Suggestion => ({
    kind,
    label: v.text,
    detail: books(v.count),
    text: `${join(from, `${field}:${kind === "tag" ? v.text : quoted(v.text)}`)} `,
    done: true,
  });

  const named = /^([A-Za-z]+):"?([^"]*)$/.exec(term);
  if (named) {
    const [, field = "", typedValue = ""] = named;
    const kind = valueFields[field.toLowerCase()];
    return kind ? find(index[kind], typedValue).slice(0, MAX).map((v) => pick(kind, v, before, field)) : [];
  }
  const tag = /^\[\s*(\w*)$/.exec(term);
  if (tag) return find(index.tag, tag[1] ?? "").slice(0, MAX).map((v) => pick("tag", v, before));

  if (normalize(term).length < 2 || /[":[\]{}]/.test(term)) return [];

  const typed = term.toLowerCase();
  const fields = fieldHints
    .filter((f) => f.name.toLowerCase().startsWith(typed) || f.name.toLowerCase().replace(/^(is|has)/, "").startsWith(typed))
    .filter((f) => f.name.toLowerCase() !== typed)
    .slice(0, MAX_FIELDS)
    .map((f): Suggestion => ({
      kind: "field",
      label: f.yesNo ? f.name : `${f.name}:`,
      detail: f.hint,
      text: join(before, f.yesNo ? `${f.name} ` : `${f.name}:`),
      done: !!f.yesNo,
    }));

  const values = (from: string, words: string) => {
    const perKind = kinds.map((kind) => find(index[kind], words).map((v) => pick(kind, v, from)));
    // a turn each, so that a word common in one kind does not hide the others
    const out: Suggestion[] = [];
    for (let i = 0; out.length < MAX && perKind.some((l) => i < l.length); i++) out.push(...perKind.flatMap((l) => l.slice(i, i + 1)));
    return out;
  };

  // "jane aus" is one name, not a word and the start of another
  let found = before.trim() && isPlain(text) ? values("", text) : [];
  if (!found.length) found = values(before, term);
  return [...fields, ...found].slice(0, MAX);
}
