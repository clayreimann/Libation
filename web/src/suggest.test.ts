import { describe, expect, it } from "vitest";
import { indexValues, suggest } from "./suggest";
import { testBook } from "./testBook";

const series = (name: string) => [{ name, order: null, index: 0, asin: "S" }];
const values = indexValues([
  testBook("1", { title: "Emma", authors: ["Jane Austen"], narrators: ["Rosamund Pike"], tags: "classic to_read" }),
  testBook("2", { title: "Persuasion", authors: ["Jane Austen"], series: series('The "Shadow" Saga'), allCategories: ["Romance"] }),
  testBook("3", { title: "Leviathan", authors: ["Paul Auster", "Shad Doe"], tags: "classic", publisher: "Faber" }),
]);
const get = (text: string) => suggest(text, values, new Date(2026, 5, 1));
const labels = (text: string) => get(text).map((s) => s.label);
const texts = (text: string) => get(text).map((s) => s.text);

describe("suggest", () => {
  it("offers every keyword before anything is typed", () => {
    expect(labels("").slice(0, 3)).toEqual(["author:", "title:", "series:"]);
    expect(labels("emma ")).toEqual(labels(""));
  });
  it("offers keywords by name or meaning", () => {
    expect(get("auth")[0]).toMatchObject({ label: "author:", text: "author:", done: false });
    expect(labels("liber")).toContain("Downloaded");
    expect(labels("genre")).toContain("category:");
  });
  it("offers names from the library, the most used first", () => {
    expect(labels("aus")).toEqual(["Jane Austen", "Paul Auster"]);
    expect(get("aus")[0]).toMatchObject({ detail: "author · 2 books", text: 'author:"Jane Austen" ', done: true });
    expect(texts("emm")).toEqual(['title:"Emma" ']);
  });
  it("lists a keyword's values", () => {
    expect(labels("author:")).toEqual(["Jane Austen", "Paul Auster", "Shad Doe"]);
    expect(labels("author: pa")).toEqual(["Paul Auster"]);
    expect(texts('author:"jane au')).toEqual(['author:"Jane Austen" ']);
    expect(texts("title:per")).toEqual(['title:"Persuasion" ']);
    expect(texts("-tags:re")).toEqual(['-tags:"to_read" ']);
    expect(labels("publisher:")).toEqual(["Faber"]);
    expect(labels("nosuch:x")).toEqual([]);
  });
  it("offers ranges for lengths, ratings and days", () => {
    expect(texts("length:")[0]).toBe("length:[0 TO 179] ");
    expect(texts("dateAdded:")[0]).toBe("dateAdded:[20260101 TO 20261231] ");
    expect(texts("length:6")).toEqual([]);
  });
  it("reads several words as one name when there is such a name", () => {
    expect(texts("jane aus")).toEqual(['author:"Jane Austen" ']);
    expect(texts("wizard paul")).toEqual(['wizard author:"Paul Auster" ']);
    expect(texts("IsRated OR paul")).toEqual(['IsRated OR author:"Paul Auster" ']);
  });
  it("drops quotes from a value", () => expect(texts("series:shad")).toEqual(['series:"The Shadow Saga" ']));
});
