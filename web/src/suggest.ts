import type { Book } from "./api/types";
import { normalize } from "./query";
import { fieldNamed, fields, textFieldNamed, type Field, type TextField } from "./searchFields";

interface Value {
  text: string;
  /** Normalized, with a space before every word. */
  key: string;
  count: number;
}

export interface Suggestion {
  field: Field;
  label: string;
  /** What the keyword means, or which field and how many books have the value. */
  detail: string;
  /** The text in the box after picking this. */
  text: string;
  /** False for a keyword, whose value comes next. */
  done: boolean;
}

/** The library's values per field, counted when a field is first asked for. */
export type ValueIndex = (field: TextField) => readonly Value[];

export function indexValues(books: readonly Book[]): ValueIndex {
  const known = new Map<TextField, Value[]>();
  return (field) => {
    let values = known.get(field);
    if (!values) {
      const seen = new Map<string, Value>();
      for (const b of books)
        for (const raw of new Set(field.get(b))) {
          const text = raw?.trim();
          if (!text) continue;
          const v = seen.get(text);
          if (v) v.count++;
          else seen.set(text, { text, key: ` ${normalize(text)}`, count: 1 });
        }
      values = [...seen.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
      known.set(field, values);
    }
    return values;
  };
}

const MAX = 8;
const MAX_VALUES = 50;
const MAX_KEYWORDS = 3;

/** Fields whose values are offered for a word typed without a keyword. */
const offered = ["author", "series", "title", "narrator", "tags", "category"].map(textFieldNamed);

/** Values holding every typed word, those that start with them first, then the most used. */
function find(values: readonly Value[], typed: string): readonly Value[] {
  const needle = ` ${normalize(typed)}`;
  if (needle === " ") return values;
  const words = needle.trim().split(" ").map((w) => ` ${w}`);
  const found = values.filter((v) => words.every((w) => v.key.includes(w)));
  return [...found.filter((v) => v.key.startsWith(needle)), ...found.filter((v) => !v.key.startsWith(needle))];
}

const quoted = (value: string) => `"${value.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim()}"`;
const books = (n: number) => `${n} ${n === 1 ? "book" : "books"}`;

const keyword = (field: Field, before: string): Suggestion =>
  field.kind === "flag"
    ? { field, label: field.hint, detail: field.name, text: `${before}${field.name} `, done: true }
    : { field, label: `${field.name}:`, detail: field.hint, text: `${before}${field.name}:`, done: false };

function presets(field: Field, before: string, today: Date): Suggestion[] {
  const make = (label: string, value: string): Suggestion => ({ field, label, detail: "", text: `${before}${field.name}:${value} `, done: true });
  if (field.kind === "number") return field.presets.map((p) => make(p.label, p.value));
  if (field.kind === "date") {
    const year = today.getFullYear();
    return [["This year", year, year], ["Last year", year - 1, year - 1], ["Last 5 years", year - 4, year], ["Before that", 1000, year - 5]].map(([label, from, to]) => make(String(label), `[${from}0101 TO ${to}1231]`));
  }
  if (field.kind === "flag") return [make("Yes", "true"), make("No", "false")];
  return [];
}

/** Where the condition being typed starts: after the last space or bracket outside quotes, and after a minus. */
function termStart(text: string): number {
  let start = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (c === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (c === "(" || c === ")" || (/\s/.test(c) && !text.slice(start, i).endsWith(":")))) start = i + 1;
  }
  while (/[-+!]/.test(text.charAt(start))) start++;
  return start;
}

/** Suggestions for the end of the text, which is where people type. All keywords when there is nothing there yet. */
export function suggest(text: string, valuesOf: ValueIndex, today = new Date()): Suggestion[] {
  const at = termStart(text);
  const before = text.slice(0, at);
  const term = text.slice(at);
  if (!term) return fields.map((f) => keyword(f, before));

  const value = (field: TextField, v: Value, from: string): Suggestion => ({
    field,
    label: v.text,
    detail: field.name === "title" ? "title" : `${field.name} · ${books(v.count)}`,
    text: `${from}${field.name}:${quoted(v.text)} `,
    done: true,
  });

  const named = /^(\p{L}+):\s*"?([^"]*)"?$/u.exec(term);
  if (named) {
    const field = fieldNamed(named[1]!);
    if (!field) return [];
    if (field.kind !== "text") return named[2] ? [] : presets(field, before, today);
    return field.opaque ? [] : find(valuesOf(field), named[2]!).slice(0, MAX_VALUES).map((v) => value(field, v, before));
  }
  if (/[":[\]{}]/.test(term)) return [];

  const typed = normalize(term);
  if (!typed) return [];
  const starts = (f: Field) => [f.name, ...(f.also ?? [])].some((n) => n.toLowerCase().startsWith(typed)) || normalize(f.hint).split(" ").includes(typed);
  const keywords = fields.filter(starts).slice(0, MAX_KEYWORDS).map((f) => keyword(f, before));
  if (typed.length < 2) return keywords;

  const values = (from: string, words: string) => {
    const perField = offered.map((f) => find(valuesOf(f), words).slice(0, MAX).map((v) => value(f, v, from)));
    // a turn each, so that a word common in one field does not hide the others
    return Array.from({ length: MAX }, (_, i) => perField.flatMap((l) => l.slice(i, i + 1))).flat();
  };
  // "jane aus" is one name, not a word and the start of another
  const whole = before.trim() && !/[":()-]|\b(AND|OR|NOT)\b/.test(before) ? values("", text) : [];
  return [...keywords, ...(whole.length ? whole : values(before, term))].slice(0, MAX);
}
