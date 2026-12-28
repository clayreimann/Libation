import { describe, expect, it } from "vitest";
import { filterBooks, isPlain, matchWords, parseSearch, sortBooks, type Filter } from "./localFilter";
import { testBook } from "./testBook";

const asins = (books: readonly { asin: string }[]) => books.map((b) => b.asin).join(" ");

describe("matchWords", () => {
  const book = testBook("B0ABC123", { title: "Ender’s Shadow", subtitle: "Café Noir", authors: ["Orson Card"], narrators: ["Stefan Rudnicki"], series: [{ name: "The Saga", order: "5", index: 5, asin: "S" }], tags: "to_read", categories: ["Science Fiction"] });
  it.each(["shado", "SHADOW", "enders", "ender's", "cafe", "ors rud", "saga", "read", "scien", "b0abc", "card and shadow", "shadow, orson"])("finds %s", (q) => expect(matchWords(q)(book)).toBe(true));
  it.each(["hadow", "shadow king", "shadows"])("does not find %s", (q) => expect(matchWords(q)(book)).toBe(false));
  it("finds a word anywhere in text written without spaces", () => {
    const jp = testBook("J", { title: "銀河鉄道の夜", authors: ["宮沢賢治"] });
    expect(matchWords("鉄道")(jp)).toBe(true);
    expect(matchWords("賢治 銀河")(jp)).toBe(true);
    expect(matchWords("海")(jp)).toBe(false);
  });
});

describe("isPlain", () => {
  it.each(["shadow", "spider-man", "witch and the wardrobe", "1984", "series", "help!", "and", "orson"])("%s", (q) => expect(isPlain(q)).toBe(true));
  it.each(["author:x", "-shadow", '"a b"', "[tag]", "shad*", "a AND b", "a or b", "NOT a", "IsLiberated", "absent", "the podcast", "a~", "(a)"])("not %s", (q) => expect(isPlain(q)).toBe(false));
});

describe("parseSearch", () => {
  it("keeps plain words here and sends syntax to the daemon", () => {
    expect(parseSearch(" shado ")).toEqual({ words: "shado", syntax: "" });
    expect(parseSearch("author:austen")).toEqual({ words: "", syntax: "author:austen" });
    expect(parseSearch('shado AND author:"Jane and Co" and tags:x')).toEqual({ words: "shado", syntax: 'author:"Jane and Co" AND tags:x' });
    expect(parseSearch("a b AND (c OR d) AND length:[1 TO 5]")).toEqual({ words: "a b", syntax: "(c OR d) AND length:[1 TO 5]" });
  });
  it("narrows by plain words next to syntax", () => {
    expect(parseSearch('author:"Jane Austen" emm')).toEqual({ words: "emm", syntax: 'author:"Jane Austen"' });
    expect(parseSearch("potter -harry")).toEqual({ words: "potter", syntax: "-harry" });
    expect(parseSearch("tags:a tags:b shado AND [ x ]")).toEqual({ words: "shado", syntax: "tags:a tags:b AND [ x ]" });
  });
  it.each(["shado OR author:x", "a AND b OR IsRated", "a not Absent", '"open AND x'])("sends all of %s", (q) => expect(parseSearch(q)).toEqual({ words: "", syntax: q }));
  it("leaves out what is still being typed", () => {
    expect(parseSearch("author:")).toEqual({ words: "", syntax: "" });
    expect(parseSearch("shado AND author:")).toEqual({ words: "shado", syntax: "" });
    expect(parseSearch("shado AND ")).toEqual({ words: "shado", syntax: "" });
    expect(parseSearch("IsRated AND -tags:")).toEqual({ words: "", syntax: "IsRated" });
  });
  it("takes a title with a colon as words", () => {
    expect(parseSearch("Omnibus: Volume One").syntax).toBe("");
    expect(parseSearch("omnibus:").words.trim()).toBe("omnibus");
    expect(parseSearch("title: x").syntax).toBe("title: x");
  });
});

describe("filterBooks", () => {
  const books = [
    testBook("done", { bookStatus: "Liberated" }),
    testBook("todo"),
    testBook("error", { bookStatus: "Error" }),
    testBook("gone", { absentFromLastScan: true }),
    testBook("episode", { isPodcastEpisode: true, parentAsin: "P", series: [{ name: "Pod", order: null, index: 0, asin: "P" }] }),
    testBook("plus", { isAudiblePlus: true, bookStatus: "Liberated", absentFromLastScan: true }),
  ];
  const f = (over: Partial<Filter>) => asins(filterBooks(books, { scope: "all", hideEpisodes: false, words: "", syntax: "", hits: null, ...over }));
  it("follows the sidebar scopes", () => {
    expect(f({ scope: "not-downloaded" })).toBe("todo episode");
    expect(f({ scope: "downloaded" })).toBe("done plus");
    expect(f({ scope: "needs-attention" })).toBe("error");
    expect(f({ scope: "unavailable" })).toBe("gone");
    expect(f({ scope: "series" })).toBe("episode");
    expect(f({ scope: "podcasts", hideEpisodes: true })).toBe("episode");
    expect(f({ scope: "plus" })).toBe("plus");
  });
  it("combines scope, words, the daemon's answer and hidden episodes", () => {
    expect(f({ hideEpisodes: true })).toBe("done todo error gone plus");
    expect(f({ scope: "downloaded", hits: new Set(["done", "todo"]) })).toBe("done");
    expect(f({ words: "plu", hits: new Set(["done", "plus"]) })).toBe("plus");
    expect(f({ hits: new Set() })).toBe("");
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
