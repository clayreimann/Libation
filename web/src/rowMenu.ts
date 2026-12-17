import type { Book } from "./api/types";

/**
 * The web counterpart of the desktop grid's right-click menu (LibationUiBase GridContextMenu and the
 * Avalonia ProductsDisplay that fills it), plus the few per-book actions the web adds (play, upload,
 * Audible link). Each row's "more" button and right-click open the same list.
 */
export type RowAction =
  | "play"
  | "liberate"
  | "redownload"
  | "splitChapters"
  | "markDownloaded"
  | "markPending"
  | "pdfDownloaded"
  | "pdfPending"
  | "convertMp3"
  | "pushProgress"
  | "absUpload"
  | "locate"
  | "editTags"
  | "trash"
  | "restore"
  | "purge"
  | "removeAudible"
  | "editTemplates"
  | "bookmarks"
  | "series"
  | "episodes"
  | "details"
  | "audible"
  | "copyRow"
  | "copyAsin";

export type ParentAction = "liberateEpisodes" | "markEpisodesDownloaded" | "markEpisodesPending" | "trashEpisodes" | "episodes" | "audible" | "copyRow" | "copyAsin";

export interface MenuEntry<A extends string = RowAction> {
  id: A;
  label: string;
  disabled?: boolean;
  title?: string;
  danger?: boolean;
}

/** Sections are drawn with a separator between them; empty sections are dropped. */
export type MenuSections<A extends string = RowAction> = MenuEntry<A>[][];

const compact = <A extends string>(sections: (MenuEntry<A> | false | null | undefined)[][]): MenuSections<A> =>
  sections.map((s) => s.filter((e): e is MenuEntry<A> => !!e)).filter((s) => s.length > 0);

export function bookMenu(b: Book): MenuSections {
  const liberated = b.bookStatus === "Liberated";
  const pdfNeeded = b.pdfStatus === "NotLiberated";

  if (b.inTrash) {
    return compact<RowAction>([
      [{ id: "restore", label: "Restore from trash" }, { id: "purge", label: "Delete permanently…", danger: true }],
      [{ id: "details", label: "Show details" }],
      [
        { id: "copyRow", label: "Copy row contents" },
        { id: "copyAsin", label: "Copy ASIN" },
      ],
    ]);
  }

  return compact<RowAction>([
    [
      liberated && { id: "play", label: "Play" },
      liberated
        ? { id: "redownload", label: "Re-download this audiobook", title: "Downloads the book again, replacing what is on disk" }
        : { id: "liberate", label: "Download this audiobook", disabled: b.absentFromLastScan && !pdfNeeded, title: b.absentFromLastScan ? "No longer in the Audible library" : undefined },
      { id: "splitChapters", label: "Download split by chapters", disabled: b.bookStatus === "Error", title: "One file per chapter for this download only; your settings are not changed" },
    ],
    [
      { id: "markDownloaded", label: "Mark as 'Downloaded'", disabled: liberated && (!b.pdfStatus || b.pdfStatus === "Liberated") },
      { id: "markPending", label: "Mark as 'Download pending'", disabled: b.bookStatus === "NotLiberated" && (!b.pdfStatus || b.pdfStatus === "NotLiberated") },
      !!b.pdfStatus && { id: "pdfDownloaded", label: "Mark PDF as 'Downloaded'", disabled: b.pdfStatus === "Liberated" },
      !!b.pdfStatus && { id: "pdfPending", label: "Mark PDF as 'Download pending'", disabled: b.pdfStatus === "NotLiberated" },
      { id: "locate", label: "Locate file…" },
    ],
    [
      { id: "convertMp3", label: "Convert to MP3", disabled: !liberated || b.isPodcastEpisode, title: "Re-encode the m4b to mp3 with the saved MP3 settings" },
      { id: "pushProgress", label: "Push Audible progress to Audiobookshelf", disabled: !liberated },
      { id: "absUpload", label: "Upload to Audiobookshelf", disabled: !liberated },
    ],
    [
      { id: "editTags", label: "Edit tags…" },
      { id: "editTemplates", label: "Edit naming templates…", title: "Opens the naming templates with this book as the preview" },
      { id: "bookmarks", label: "View bookmarks/clips" },
      b.series.length > 0 && !b.isPodcastEpisode && { id: "series", label: "View all books in series" },
      !!b.parentAsin && { id: "episodes", label: "View all episodes in series" },
      { id: "details", label: "Show details" },
      { id: "audible", label: "Open on Audible" },
    ],
    [
      { id: "copyRow", label: "Copy row contents" },
      { id: "copyAsin", label: "Copy ASIN" },
    ],
    [
      { id: "trash", label: "Remove from library", title: "Moves the book to the trash" },
      b.isAudiblePlus && { id: "removeAudible", label: "Remove Plus book from Audible library…", danger: true },
    ],
  ]);
}

/** A podcast parent row stands for its episodes, as a series row does on the desktop. */
export function parentMenu(_parent: Book, episodes: readonly Book[]): MenuSections<ParentAction> {
  const anyToDo = episodes.some((e) => e.bookStatus !== "Liberated" && !e.absentFromLastScan);
  return compact<ParentAction>([
    [
      { id: "liberateEpisodes", label: "Liberate all episodes", disabled: episodes.length > 0 && !anyToDo, title: "Queues every episode that is not downloaded yet" },
      { id: "markEpisodesDownloaded", label: "Mark all episodes as 'Downloaded'" },
      { id: "markEpisodesPending", label: "Mark all episodes as 'Download pending'" },
    ],
    [
      { id: "episodes", label: "View all episodes in series" },
      { id: "audible", label: "Open on Audible" },
    ],
    [
      { id: "copyRow", label: "Copy row contents" },
      { id: "copyAsin", label: "Copy ASIN" },
    ],
    [{ id: "trashEpisodes", label: "Remove all episodes from library" }],
  ]);
}

/** Tab-separated, like the desktop's "Copy Row Contents". */
export function rowText(b: Book): string {
  const series = b.series.map((s) => (s.order ? `${s.name} #${s.order}` : s.name)).join(", ");
  return [b.title, b.subtitle ?? "", b.authors.join(", "), b.narrators.join(", "), series, String(b.lengthInMinutes), b.bookStatus, b.asin].join("\t");
}

/** Needs no secure context: the daemon is usually reached over plain http on a LAN, where navigator.clipboard is missing. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the textarea copy
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    ta.remove();
  }
}

/** Keeps a menu opened at (x, y) inside the viewport. */
export function placeMenu(x: number, y: number, w: number, h: number, vw: number, vh: number, margin = 8): { left: number; top: number } {
  const left = Math.max(margin, Math.min(x, vw - w - margin));
  const top = y + h + margin > vh ? Math.max(margin, y - h) : y;
  return { left, top: Math.min(top, Math.max(margin, vh - h - margin)) };
}
