import { describe, expect, it } from "vitest";
import { explicit, joinChips, parse, sameSearch, splitChips } from "./query";
import { testBook } from "./testBook";

const stars = (overall: number) => ({ overall, performance: 0, story: 0 });
const emma = testBook("B0EMMA", {
  title: "Emma", subtitle: "A Novel", authors: ["Jane Austen"], narrators: ["Emma Thompson", "Zoë Wanamaker"], tags: "classic to_read", publisher: "Penguin Audio",
  allCategories: ["Fiction", "Romance"], lengthInMinutes: 945, productRating: stars(4.6), bookStatus: "Liberated", dateAdded: "2025-06-30T10:00:00", lastDownloadedFormat: "AAC-LC (2ch | 44,100Hz | 128kbps)",
});
const shadow = testBook("B0SHAD", {
  title: "Ender’s Shadow", authors: ["Orson Scott Card"], narrators: ["Scott Brick"], series: [{ name: "The Shadow Series", order: "1", index: 1, asin: "S1" }], lengthInMinutes: 60, dateAdded: "2024-12-31T10:00:00", myRating: stars(5),
});
const omnibus = testBook("B0OMNI", { title: "Omnibus: Volume One", authors: ["Paul Auster"], absentFromLastScan: true, dateAdded: "2025-01-01T00:00:00", isPodcastEpisode: true });
const never = testBook("B0NOWN", { title: "Now or Never", authors: ["Absent Friend"], tags: "classics", dateAdded: "2020-02-02T00:00:00" });
const all = [emma, shadow, omnibus, never];
const names = new Map([[emma, "emma"], [shadow, "shadow"], [omnibus, "omnibus"], [never, "never"]]);
const search = (q: string) => all.filter(parse(q) ?? (() => true)).map((b) => names.get(b)).join(" ");

describe("parse", () => {
  it.each([
    // words
    ["", "emma shadow omnibus never"], ["shado", "shadow"], ["enders", "shadow"], ["ender's SHAD", "shadow"], ["hadow", ""], ["zoe", "emma"], ["aus", "emma omnibus"], ["aus emma", "emma"],
    ["pengui", "emma"], ["romance", "emma"], ["to_read", "emma"], ["b0emma", "emma"], ["jane thompson", "emma"], ['"scott card"', "shadow"], ['"jane aus"', ""], ['"austen emma"', ""], ["enders and scott", "shadow"],
    ["now or never", "never"], ["Omnibus: Volume One", "omnibus"], ["em?a", "emma"], ["e*a", "emma"], ["shadow!", "shadow"],
    // fields
    ["author:aus", "emma omnibus"], ["Authors: aus", "emma omnibus"], ['author:"Jane Austen"', "emma"], ['author:"Jane Aus"', ""], ["title:emma", "emma"], ["narrator:emma", "emma"], ["author:emma", ""],
    ["series:shad", "shadow"], ["SeriesId:s1", "shadow"], ["tags:classic", "emma never"], ['tags:"classic"', "emma"], ["[classic]", "emma never"], ["tags:*", "emma never"], ["category:rom", "emma"], ["codec:aac", "emma"],
    ["author:(jane OR orson)", "emma shadow"], ["title:absent", ""], ["author:absent", "never"], ["asin:b0omni", "omnibus"],
    // numbers and dates
    ["length:60", "shadow omnibus never"], ["length:[61 TO 1000]", "emma"], ["length:{60 TO 945}", ""], ["hours:15", "emma"], ["rating:[4.5 TO 5]", "emma"], ["rating:4.6", "emma"], ["bitrate:128", "emma"], ["sampleRate:44100", "emma"], ["length:x", ""],
    ["dateAdded:2025", "emma omnibus"], ["dateAdded:202506", "emma"], ["dateAdded:2025-06-30", "emma"], ["dateAdded:[20241231 TO 20250101]", "shadow omnibus"], ["dateAdded:[2024 TO 2025]", "emma shadow omnibus"], ["lastDownloaded:[2000 TO 2100]", ""], ["length:[100 TO *]", "emma"],
    // yes/no
    ["IsLiberated", "emma"], ["-IsLiberated", "shadow omnibus never"], ["IsLiberated:false", "shadow omnibus never"], ["absent", "omnibus"], ['"absent"', "never"], ["IsRated", "shadow"], ["TitleHasColon", "omnibus"], ["isinseries", "shadow"],
    // combinations
    ["-author:aus", "shadow never"], ["shadow OR emma", "emma shadow"], ["author:jane or author:orson", "emma shadow"], ["NOT author:aus", "shadow never"], ["-(emma OR shadow)", "omnibus never"],
    ["(emma OR shadow) -IsLiberated", "shadow"], ["emma OR shadow author:orson", "emma shadow"], ["-IsLiberated AND -LiberatedError AND -AbsentFromLastScan", "shadow never"], ["AbsentFromLastScan && -IsLiberated", "omnibus"],
    ["((emma) || (tags:classics))", "emma never"],
    // unfinished or malformed
    ["author:", "emma shadow omnibus never"], ["emma author:", "emma"], ["emma OR", "emma"], ["OR emma", "emma"], ["emma AND", "emma"], ['author:"jane', "emma"], ["(emma", "emma"], ["emma)", "emma"], [") emma", "emma"], ["length:[60 TO", "emma shadow omnibus never"], ["NOT", "emma shadow omnibus never"], ["-", "emma shadow omnibus never"], ["(((", "emma shadow omnibus never"], ['"', "emma shadow omnibus never"], ["emma \\", "emma"],
  ])("%s", (q, expected) => expect(search(q)).toBe(expected));
});

describe("splitChips", () => {
  const show = (text: string, settled = false) => {
    const { chips, draft } = splitChips(text, settled);
    return [...chips.map((c) => `${c.negated ? "not " : ""}${c.field.name}=${c.value}`), draft];
  };
  it("makes a chip of a condition once it is followed by a space, or settled", () => {
    expect(show("author:aus")).toEqual(["author:aus"]);
    expect(show("author:aus ")).toEqual(["author=aus", ""]);
    expect(show("author:aus", true)).toEqual(["author=aus", ""]);
    expect(show('author:"Jane Austen" -tags:read [x] IsRated emm')).toEqual(["author=Jane Austen", "not tags=read", "tags=x", "IsRated=", "emm"]);
    expect(show("author: ", true)).toEqual(["author: "]);
  });
  it("leaves words exactly as typed", () => {
    expect(show("the  lion and ")).toEqual(["the  lion and "]);
    expect(show("lion author:x  king ")).toEqual(["author=x", "lion  king "]);
  });
  it("drops the and between chips", () => {
    expect(show("author:x AND tags:y and king", true)).toEqual(["author=x", "tags=y", "king"]);
  });
  it("keeps text whose order matters", () => {
    for (const q of ["author:x OR author:y", "(author:x) tags:y", "NOT author:x", "author:x or tags:y"]) expect(show(q, true)).toEqual([q]);
  });
  it("reads ranges aloud", () => {
    expect(show("length:[60 TO 300] ")).toEqual(["length=60 to 300", ""]);
    expect(show("length:[601 TO 99999] ")).toEqual(["length=601 or more", ""]);
    expect(show("length:[0 TO 179] ")).toEqual(["length=up to 179", ""]);
  });
  it("puts back together what it took apart", () => {
    for (const q of ['emma author:"Jane Austen" tags:x', "-IsRated shad ", "a  b"]) {
      const once = splitChips(q, true);
      const text = joinChips(once.chips, once.draft);
      expect(splitChips(text, true)).toEqual(once);
      expect(all.filter(parse(text) ?? (() => true))).toEqual(all.filter(parse(q) ?? (() => true)));
    }
  });
});

describe("explicit", () => {
  it("writes the ANDs the desktop app needs", () => {
    expect(explicit('author:"Jane Austen" emma -IsRated ')).toBe('author:"Jane Austen" AND emma AND -IsRated');
    expect(explicit("a AND b")).toBe("a AND b");
    expect(explicit("(a OR b) -(c d)")).toBe("(a OR b) AND -(c AND d)");
    expect(explicit("NOT a b")).toBe("NOT a AND b");
    expect(explicit("  ")).toBe("");
  });
  it("tells the same search written differently", () => {
    expect(sameSearch("author:x tags:y ", "author:x AND tags:y")).toBe(true);
    expect(sameSearch("author:x", "author:y")).toBe(false);
  });
});
