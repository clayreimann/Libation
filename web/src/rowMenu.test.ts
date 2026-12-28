import { describe, expect, it } from "vitest";
import type { Book } from "./api/types";
import { bookMenu, parentMenu, placeMenu, rowText } from "./rowMenu";

const book = (over: Partial<Book> = {}): Book => ({
  asin: "B0001",
  title: "Title",
  subtitle: null,
  authors: ["Ann Author"],
  narrators: ["Ned Narrator"],
  series: [],
  lengthInMinutes: 90,
  bookStatus: "NotLiberated",
  pdfStatus: null,
  dateAdded: "2026-01-01T00:00:00Z",
  account: "a@example.com",
  locale: "us",
  contentType: "Product",
  isPodcastEpisode: false,
  tags: "",
  inTrash: false,
  categories: [],
  productRating: { overall: 0, performance: 0, story: 0 },
  myRating: { overall: 0, performance: 0, story: 0 },
  hasPdf: false,
  isAudiblePlus: false,
  isSpatial: false,
  absentFromLastScan: false,
  partialDownload: false,
  isPodcastParent: false, publisher: null, isAbridged: false, datePublished: null, isFinished: false, allCategories: [],
  ...over,
});

const ids = (b: Book) => bookMenu(b).flat().map((e) => e.id);
const entry = (b: Book, id: string) => bookMenu(b).flat().find((e) => e.id === id);

describe("bookMenu", () => {
  it("offers download for a book that is not liberated and re-download with play for one that is", () => {
    expect(ids(book())).toContain("liberate");
    expect(ids(book())).not.toContain("redownload");
    expect(ids(book())).not.toContain("play");
    const done = ids(book({ bookStatus: "Liberated" }));
    expect(done).toContain("redownload");
    expect(done).toContain("play");
    expect(done).not.toContain("liberate");
  });

  it("enables the mark items like the desktop, counting the PDF", () => {
    expect(entry(book(), "markPending")?.disabled).toBe(true);
    expect(entry(book(), "markDownloaded")?.disabled).toBe(false);
    expect(entry(book({ bookStatus: "Liberated" }), "markDownloaded")?.disabled).toBe(true);
    expect(entry(book({ bookStatus: "Liberated", pdfStatus: "NotLiberated" }), "markDownloaded")?.disabled).toBe(false);
  });

  it("shows PDF status items only for a book with a PDF", () => {
    expect(ids(book())).not.toContain("pdfDownloaded");
    const withPdf = book({ hasPdf: true, pdfStatus: "Liberated" });
    expect(entry(withPdf, "pdfDownloaded")?.disabled).toBe(true);
    expect(entry(withPdf, "pdfPending")?.disabled).toBe(false);
  });

  it("disables split by chapters for a book in error and liberated-only actions until liberated", () => {
    expect(entry(book({ bookStatus: "Error" }), "splitChapters")?.disabled).toBe(true);
    expect(entry(book(), "convertMp3")?.disabled).toBe(true);
    expect(entry(book({ bookStatus: "Liberated" }), "convertMp3")?.disabled).toBe(false);
    expect(entry(book({ bookStatus: "Liberated", isPodcastEpisode: true }), "convertMp3")?.disabled).toBe(true);
  });

  it("adds series, episodes and Remove from Audible only where they apply", () => {
    expect(ids(book())).not.toContain("series");
    expect(ids(book({ series: [{ asin: "S1", name: "Saga", order: "1", index: 1 }] }))).toContain("series");
    expect(ids(book({ parentAsin: "P1", isPodcastEpisode: true }))).toContain("episodes");
    expect(ids(book())).not.toContain("removeAudible");
    expect(ids(book({ isAudiblePlus: true }))).toContain("removeAudible");
  });

  it("offers only restore, delete, details and copy in the trash", () => {
    expect(ids(book({ inTrash: true }))).toEqual(["restore", "purge", "details", "copyRow", "copyAsin"]);
  });

  it("never returns an empty section", () => {
    for (const b of [book(), book({ inTrash: true }), book({ bookStatus: "Liberated", hasPdf: true, pdfStatus: "Liberated", isAudiblePlus: true })])
      expect(bookMenu(b).every((s) => s.length > 0)).toBe(true);
  });
});

describe("parentMenu", () => {
  it("disables liberate all episodes when every loaded episode is liberated", () => {
    const p = book({ isPodcastParent: true });
    const first = (eps: Book[]) => parentMenu(p, eps)[0]![0]!;
    expect(first([book({ bookStatus: "Liberated" })]).disabled).toBe(true);
    expect(first([book({ bookStatus: "Liberated" }), book()]).disabled).toBe(false);
    expect(first([]).disabled).toBe(false);
  });
});

describe("rowText", () => {
  it("joins the visible fields with tabs", () => {
    expect(rowText(book({ series: [{ asin: "S1", name: "Saga", order: "2", index: 2 }] }))).toBe("Title\t\tAnn Author\tNed Narrator\tSaga #2\t90\tNotLiberated\tB0001");
  });
});

describe("placeMenu", () => {
  it("keeps the menu on screen", () => {
    expect(placeMenu(10, 10, 200, 300, 1000, 800)).toEqual({ left: 10, top: 10 });
    expect(placeMenu(950, 10, 200, 300, 1000, 800).left).toBe(792);
    expect(placeMenu(10, 700, 200, 300, 1000, 800).top).toBe(400);
    expect(placeMenu(10, 100, 200, 900, 1000, 800).top).toBe(8);
  });
});
