import { describe, expect, it } from "vitest";
import { filterBooks, sortBooks, type Filter } from "./localFilter";
import { testBook } from "./testBook";

const asins = (books: readonly { asin: string }[]) => books.map((b) => b.asin).join(" ");

describe("filterBooks", () => {
  const books = [
    testBook("done", { bookStatus: "Liberated" }),
    testBook("todo"),
    testBook("error", { bookStatus: "Error" }),
    testBook("gone", { absentFromLastScan: true }),
    testBook("episode", { isPodcastEpisode: true, parentAsin: "P", series: [{ name: "Pod", order: null, index: 0, asin: "P" }] }),
    testBook("plus", { isAudiblePlus: true, bookStatus: "Liberated", absentFromLastScan: true }),
  ];
  const f = (over: Partial<Filter>) => asins(filterBooks(books, { scope: "all", hideEpisodes: false, query: "", ...over }));
  it("follows the sidebar scopes", () => {
    expect(f({ scope: "not-downloaded" })).toBe("todo episode");
    expect(f({ scope: "downloaded" })).toBe("done plus");
    expect(f({ scope: "needs-attention" })).toBe("error");
    expect(f({ scope: "unavailable" })).toBe("gone");
    expect(f({ scope: "series" })).toBe("episode");
    expect(f({ scope: "podcasts", hideEpisodes: true })).toBe("episode");
    expect(f({ scope: "plus" })).toBe("plus");
  });
  it("combines scope, words and hidden episodes", () => {
    expect(f({ hideEpisodes: true })).toBe("done todo error gone plus");
    expect(f({ scope: "downloaded", query: "plu" })).toBe("plus");
    expect(f({ query: "tit -absent", hideEpisodes: true })).toBe("done todo error");
  });
});

describe("sortBooks", () => {
  const books = [
    testBook("b", { title: "beta", authors: ["Zed"], dateAdded: "2024-01-02T00:00:00", series: [{ name: "S", order: "10", index: 10, asin: "S" }] }),
    testBook("a", { title: "Alpha", dateAdded: "2024-01-03T00:00:00", lastDownloaded: "2024-05-01T00:00:00" }),
    testBook("c", { title: "Alpha", subtitle: "Two", authors: ["adam"], dateAdded: "2024-01-02T00:00:00", series: [{ name: "s", order: "2", index: 2, asin: "S" }] }),
  ];
  it("is newest first by default, then by ASIN", () => expect(asins(sortBooks(books, null))).toBe("a b c"));
  it("ignores case and puts missing values last in both directions", () => {
    expect(asins(sortBooks(books, { key: "title", dir: "asc" }))).toBe("a c b");
    expect(asins(sortBooks(books, { key: "author", dir: "asc" }))).toBe("c b a");
    expect(asins(sortBooks(books, { key: "author", dir: "desc" }))).toBe("b c a");
    expect(asins(sortBooks(books, { key: "lastDownload", dir: "desc" }))).toBe("a c b");
  });
  it("orders a series by position", () => {
    expect(asins(sortBooks(books, { key: "series", dir: "asc" }))).toBe("c b a");
    expect(asins(sortBooks(books, { key: "series", dir: "desc" }))).toBe("b c a");
  });
});
