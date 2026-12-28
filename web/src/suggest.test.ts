import { describe, expect, it } from "vitest";
import { buildValueIndex, suggest } from "./suggest";
import { testBook } from "./testBook";

const series = (name: string) => [{ name, order: null, index: 0, asin: "S" }];
const index = buildValueIndex([
  testBook("1", { authors: ["Jane Austen"], narrators: ["Rosamund Pike"], tags: "classic to_read" }),
  testBook("2", { authors: ["Jane Austen"], series: series('The "Shadow" Saga'), categories: ["Romance"] }),
  testBook("3", { authors: ["Paul Auster", "Shad Doe"], tags: "classic" }),
]);
const labels = (text: string) => suggest(text, index).map((s) => s.label);
const texts = (text: string) => suggest(text, index).map((s) => s.text);

describe("suggest", () => {
  it("offers names, the most used first", () => {
    expect(labels("aus")).toEqual(["Jane Austen", "Paul Auster"]);
    expect(suggest("aus", index)[0]).toMatchObject({ kind: "author", detail: "2 books", text: 'author:"Jane Austen" ', done: true });
  });
  it("offers fields", () => {
    expect(suggest("narr", index)[0]).toMatchObject({ label: "narrator:", text: "narrator:", done: false });
    expect(suggest("lib", index)[0]).toMatchObject({ label: "IsLiberated", text: "IsLiberated ", done: true });
  });
  it("lists a field's values, keeping the name as typed", () => {
    expect(labels("author:")).toEqual(["Jane Austen", "Paul Auster", "Shad Doe"]);
    expect(texts("Author:pau")).toEqual(['Author:"Paul Auster" ']);
    expect(texts('author:"jane au')).toEqual(['author:"Jane Austen" ']);
    expect(texts("tags:re")).toEqual(["tags:to_read "]);
    expect(texts("[cl")).toEqual(["tags:classic "]);
    expect(labels("title:x")).toEqual([]);
  });
  it("reads several plain words as one name when there is such a name", () => {
    expect(texts("jane aus")).toEqual(['author:"Jane Austen" ']);
    expect(texts("wizard pau")).toEqual(['wizard AND author:"Paul Auster" ']);
  });
  it("joins with AND only where an operator is missing", () => {
    expect(texts("IsRated pau")).toEqual(['IsRated AND author:"Paul Auster" ']);
    expect(texts("IsRated OR pau")).toEqual(['IsRated OR author:"Paul Auster" ']);
    expect(texts("-author:pau")).toEqual(['-author:"Paul Auster" ']);
    expect(texts("(author:pau")).toEqual(['(author:"Paul Auster" ']);
    expect(texts('author:"Jane Austen" roma')).toEqual(['author:"Jane Austen" AND category:"Romance" ']);
  });
  it("drops quotes from a value", () => expect(texts("series:shad")).toEqual(['series:"The Shadow Saga" ']));
  it("stays quiet for a single letter or a finished term", () => {
    expect(labels("a")).toEqual([]);
    expect(labels('author:"Jane Austen" ')).toEqual([]);
  });
});
