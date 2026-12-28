import type { Book } from "./api/types";
import { fieldNamed, wordFields, type Field, type TextField } from "./searchFields";

export type Match = (b: Book) => boolean;

/** Lower case without accents, apostrophes or punctuation, so "enders cafe" finds "Ender’s Café". */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\p{M}'’‘ʼ]/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Written without spaces between words, so a word can start anywhere. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

/** Per book, what each field holds: normalized, a space around every word and a bar between values. */
const texts = new WeakMap<Book, Map<TextField, string>>();
function textOf(b: Book, field: TextField): string {
  let known = texts.get(b);
  if (!known) texts.set(b, (known = new Map()));
  let text = known.get(field);
  if (text === undefined) {
    const values = field.get(b).map((v) => normalize(v ?? "")).filter(Boolean);
    known.set(field, (text = values.length ? ` ${values.join(" | ")} ` : ""));
  }
  return text;
}

interface Term {
  type: "term";
  start: number;
  end: number;
  negated: boolean;
  field: Field | null;
  /** The value as written, without quotes. */
  value: string;
  quoted: boolean;
  /** Bounds of a range. */
  range: { from: string; to: string; open: boolean; close: boolean } | null;
  /** A bracketed list of values for the field. */
  group: boolean;
}
interface Mark {
  type: "(" | ")" | "or" | "and" | "not";
  start: number;
  end: number;
  negated: boolean;
}
type Token = Term | Mark;

const isWord = (t: Token | undefined): boolean => t?.type === "term" && !t.field && !t.negated;

/** Never fails: what makes no sense as a condition is read as words, or left out while it is unfinished. */
function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const take = (re: RegExp): RegExpExecArray | null => {
    re.lastIndex = i;
    const m = re.exec(text);
    if (m) i = re.lastIndex;
    return m;
  };
  while ((take(/\s*/y), i < text.length)) {
    const start = i;
    const op = take(/(?:(AND|&&)|(OR|\|\|)|(NOT))(?=\s|$)/y);
    if (op) {
      out.push({ type: op[1] ? "and" : op[2] ? "or" : "not", start, end: i, negated: false });
      continue;
    }
    const sign = take(/[-+!]+(?=\S)/y);
    const negated = !!sign && /[-!]/.test(sign[0]);
    if (take(/\(/y)) {
      out.push({ type: "(", start, end: i, negated });
      continue;
    }
    if (take(/\)/y)) {
      out.push({ type: ")", start, end: i, negated: false });
      continue;
    }
    const term: Term = { type: "term", start, end: 0, negated, field: null, value: "", quoted: false, range: null, group: false };
    const tag = take(/\[\s*([\p{L}\p{N}_]+)\s*\]/uy);
    const named = tag ? null : /([\p{L}]+):\s*/uy;
    if (named) {
      named.lastIndex = i;
      const m = named.exec(text);
      const field = m && fieldNamed(m[1]!);
      if (field) {
        term.field = field;
        i = named.lastIndex;
      }
    }
    if (tag) {
      term.field = fieldNamed("tags")!;
      term.value = tag[1]!;
    } else {
      const quoted = take(/"((?:[^"\\]|\\.)*)("|$)(?:[~^][\d.]*)?/y);
      const range = quoted || !term.field ? null : take(/([[{])\s*([^\s\]}]*)(?:\s+(?:TO\s+)?([^\s\]}]*))?\s*([\]}]|$)/iy);
      const group = quoted || range || !term.field ? null : take(/\(([^()]*)(?:\)|$)/y);
      if (quoted) Object.assign(term, { value: quoted[1]!.replace(/\\(.)/g, "$1"), quoted: true });
      else if (range) term.range = { from: range[2]!, to: range[4] ? (range[3] ?? "") : "", open: range[1] === "{", close: range[4] === "}" };
      else if (group) Object.assign(term, { value: group[1]!, group: true });
      else {
        const word = take(/(?:\\.|[^\s()"])+/y);
        if (word) term.value = word[0].replace(/\\(.)/g, "$1").replace(/[~^][\d.]*$/, "");
        else if (!term.field) i++;
      }
    }
    if (!term.field && !term.quoted) {
      // a yes/no field's name stands for itself
      const flag = fieldNamed(term.value);
      if (flag?.kind === "flag") Object.assign(term, { field: flag, value: "" });
    }
    term.end = i;
    out.push(term);
  }

  // "now or never" is a title, "tags:a or tags:b" is not
  return out.flatMap((t, n): Token[] => {
    if (!isWord(t) || (t as Term).quoted || out.length === 1) return [t];
    const word = (t as Term).value.toLowerCase();
    if (word === "and") return [{ type: "and", start: t.start, end: t.end, negated: false }];
    const around = n > 0 && n < out.length - 1 && !(isWord(out[n - 1]) && isWord(out[n + 1]));
    return word === "or" && around ? [{ type: "or", start: t.start, end: t.end, negated: false }] : [t];
  });
}

function matchText(value: string, quoted: boolean, fields: readonly TextField[]): Match | null {
  let test: (text: string) => boolean;
  if (!quoted && /[*?]/.test(value)) {
    if (/^\**$/.test(value)) return (b) => fields.some((f) => textOf(b, f) !== "");
    const pattern = value.split(/([*?])/).map((p) => (p === "*" ? "[^ ]*" : p === "?" ? "[^ ]" : normalize(p)));
    const re = new RegExp(` ${pattern.join("")} `, "u");
    test = (text) => re.test(text);
  } else {
    const words = normalize(value);
    if (!words) return null;
    // quoted words are whole words, others may be the start of one
    const needle = UNSPACED.test(words) ? words : quoted ? ` ${words} ` : ` ${words}`;
    test = (text) => text.includes(needle);
  }
  return (b) => fields.some((f) => test(textOf(b, f)));
}

const digits = (text: string) => text.replace(/\D/g, "");

function matchTerm(t: Term): Match | null {
  const { field, value, range } = t;
  if (!field) return matchText(value, t.quoted, wordFields);
  if (t.group) return parse(value, field);
  switch (field.kind) {
    case "text": {
      if (!range) return matchText(value, t.quoted, [field]);
      const from = normalize(range.from);
      const to = normalize(range.to);
      if (!to) return null;
      return (b) => field.get(b).some((v) => { const n = normalize(v ?? ""); return n && n >= from && (n <= to || n.startsWith(to)); });
    }
    case "flag": {
      const wanted = !/^(false|no)$/i.test(value);
      return (b) => field.get(b) === wanted;
    }
    case "number": {
      if (!(range ? range.to : value)) return null;
      const bound = (text: string, open: number) => (text === "*" || text === "" ? open : Number(text));
      const from = range ? bound(range.from, -Infinity) : Number(value);
      const to = range ? bound(range.to, Infinity) : from;
      return (b) => {
        const v = field.get(b);
        if (v === null) return false;
        const n = Math.round(v * 100) / 100;
        return (range?.open ? n > from : n >= from) && (range?.close ? n < to : n <= to);
      };
    }
    case "date": {
      if (!(range ? range.to : digits(value))) return null;
      // a year or a month stands for all of its days
      const from = digits(range ? range.from : value).padEnd(8, "0");
      const to = digits(range ? range.to : value).padEnd(8, "9");
      return (b) => {
        const day = digits(field.get(b)?.slice(0, 10) ?? "");
        return !!day && (range?.open ? day > from : day >= from) && (range?.close ? day < to : day <= to);
      };
    }
  }
}

const both = (all: readonly Match[]): Match | null => (all.length < 2 ? (all[0] ?? null) : (b) => all.every((m) => m(b)));
const either = (all: readonly Match[]): Match | null => (all.length < 2 ? (all[0] ?? null) : (b) => all.some((m) => m(b)));

/**
 * What the search box's text asks for, or null when that is everything. Conditions next to each other must all hold;
 * OR between them, NOT or a minus before them and brackets around them work as in the desktop app.
 */
export function parse(text: string, within?: Field): Match | null {
  const tokens = tokenize(text);
  let at = 0;
  const anyOf = (): Match | null => {
    const options: Match[] = [];
    do {
      const all: Match[] = [];
      for (let t = tokens[at]; t && t.type !== "or" && t.type !== ")"; t = tokens[at]) {
        const m = one();
        if (m) all.push(m);
      }
      const m = both(all);
      if (m) options.push(m);
    } while (tokens[at]?.type === "or" && ++at);
    return either(options);
  };
  const one = (): Match | null => {
    const t = tokens[at++];
    if (!t || t.type === "and" || t.type === "or" || t.type === ")") return null;
    let m: Match | null;
    if (t.type === "not") {
      m = tokens[at]?.type === "or" || tokens[at]?.type === ")" ? null : one();
      return m && ((b) => !m!(b));
    }
    if (t.type === "(") {
      m = anyOf();
      if (tokens[at]?.type === ")") at++;
    } else if (t.type === "term") m = matchTerm(within && !t.field ? { ...t, field: within } : t);
    else return null;
    return m && t.negated ? (b) => !m!(b) : m;
  };
  const all: Match[] = [];
  while (at < tokens.length) {
    const m = anyOf();
    if (m) all.push(m);
    // a closing bracket without an opening one
    if (tokens[at]?.type === ")") at++;
  }
  return both(all);
}

export interface Chip {
  /** The condition as text. */
  raw: string;
  negated: boolean;
  field: Field;
  /** Empty for a yes/no field, which its name says all about. */
  value: string;
}

export interface Parts {
  chips: Chip[];
  /** What is left to show as text. */
  draft: string;
}

function chipValue(t: Term): string {
  if (t.field?.kind === "flag") return /^(false|no)$/i.test(t.value) ? "no" : "";
  if (!t.range) return t.value;
  const { from, to } = t.range;
  const high = Number(to) >= 99999 && t.field?.kind === "number";
  return high || to === "*" ? `${from} or more` : from === "*" || from === "0" ? `up to ${to}` : `${from} to ${to}`;
}

/** Whether a condition says something yet; "author:" does not. */
const isComplete = (t: Term) => t.field?.kind === "flag" || (t.range ? t.range.to !== "" : t.value.trim() !== "");

/**
 * Takes the conditions with a field out of the text to show as chips. A condition the text ends with may still be being
 * typed and stays text, unless `settled`. With OR, NOT or brackets the order matters, so all of it stays text.
 */
export function splitChips(text: string, settled: boolean): Parts {
  const tokens = tokenize(text);
  if (tokens.some((t) => t.type !== "term" && t.type !== "and")) return { chips: [], draft: text };
  const chips: Chip[] = [];
  let draft = "";
  let from = 0;
  const isChip = (t: Token | undefined): t is Term & { field: Field } => t?.type === "term" && !!t.field && isComplete(t) && (settled || t.end < text.length);
  tokens.forEach((t, n) => {
    if (isChip(t)) chips.push({ raw: text.slice(t.start, t.end).trim(), negated: t.negated, field: t.field, value: chipValue(t) });
    // an "and" between chips joins nothing any more
    else if (t.type !== "and" || !(isChip(tokens[n - 1]) || isChip(tokens[n + 1]))) return;
    draft += text.slice(from, t.start);
    from = Math.min(text.length, t.end + 1);
  });
  return { chips, draft: draft + text.slice(from) };
}

export const joinChips = (chips: readonly Chip[], draft: string): string => chips.map((c) => `${c.raw} `).join("") + draft;

/** The same search with every AND written out: without one the desktop app and the API take any of the conditions. */
export function explicit(text: string): string {
  let out = "";
  let open = true;
  for (const t of tokenize(text)) {
    if (t.type === "and") continue;
    const raw = text.slice(t.start, t.end).trim();
    if (t.type === ")") out += raw;
    else out += `${out === "" || out.endsWith("(") ? "" : open || t.type === "or" ? " " : " AND "}${raw}`;
    open = t.type !== "term" && t.type !== ")";
  }
  return out;
}

export const sameSearch = (a: string, b: string): boolean => explicit(a) === explicit(b);
