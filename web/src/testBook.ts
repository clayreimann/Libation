import type { Book } from "./api/types";

/** A complete book for tests. */
export function testBook(asin: string, over: Partial<Book> = {}): Book {
  const rating = { overall: 0, performance: 0, story: 0 };
  return {
    asin, title: `Title ${asin}`, subtitle: null, authors: [], narrators: [], series: [], lengthInMinutes: 60, bookStatus: "NotLiberated", pdfStatus: null,
    dateAdded: "2024-01-01T00:00:00", account: "a", locale: "us", contentType: "Product", isPodcastEpisode: false, tags: "", inTrash: false, categories: [],
    productRating: rating, myRating: rating, hasPdf: false, isAudiblePlus: false, includedUntil: null, lastDownloaded: null, lastDownloadedVersion: null,
    lastDownloadedFormat: null, isSpatial: false, pictureId: null, parentAsin: null, absentFromLastScan: false, partialDownload: false, isPodcastParent: false, publisher: null, isAbridged: false, datePublished: null, isFinished: false, allCategories: [],
    ...over,
  };
}
