import type { TemplatePreview, TemplatePreviewRequest } from "./api/types";

export type TemplateKind = "folder" | "file" | "chapterFile" | "chapterTitle";

export const TEMPLATE_LABELS: Record<TemplateKind, { marker: string; label: string }> = {
  folder: { marker: "A", label: "Folder template" },
  file: { marker: "B", label: "File template" },
  chapterFile: { marker: "C", label: "Chapter file template" },
  chapterTitle: { marker: "D", label: "Chapter title template" },
};

export type TemplateValues = Record<TemplateKind, string>;
export type PreviewResults = Partial<Record<TemplateKind, TemplatePreview>>;

export type Origin = TemplateKind | "books" | "extension";

export interface Segment {
  origin: Origin;
  /** Null when there is nothing to show; `missing` says why. */
  text: string | null;
  missing?: "empty" | "invalid" | "pending";
}

export interface PathLine {
  segments: Segment[];
  separator: string;
}

/** One request per non-blank draft; file paths carry the folder draft so they never use the saved one. */
export function previewRequests(values: TemplateValues, asin: string | null): { kind: TemplateKind; body: TemplatePreviewRequest }[] {
  return (Object.keys(TEMPLATE_LABELS) as TemplateKind[])
    .filter((kind) => values[kind].trim())
    .map((kind) => ({
      kind,
      body: { template: values[kind], kind, asin, folderTemplate: kind === "file" || kind === "chapterFile" ? values.folder : null },
    }));
}

function missing(kind: TemplateKind, values: TemplateValues, results: PreviewResults): Segment {
  const why = !values[kind].trim() ? "empty" : results[kind] && !results[kind]!.valid ? "invalid" : "pending";
  return { origin: kind, text: null, missing: why };
}

const trimEnd = (dir: string) => dir.replace(/(?!^)[/\\]+$/, "");

export function pathLine(kind: "file" | "chapterFile", values: TemplateValues, results: PreviewResults, booksDraft?: string): PathLine {
  const own = values[kind].trim() ? results[kind]?.parts : null;
  const folderParts = values.folder.trim() ? results.folder?.parts : null;
  const any = own ?? folderParts ?? results.file?.parts ?? results.chapterFile?.parts;
  const books = booksDraft?.trim() || any?.booksDir;
  const folder = folderParts?.folder;
  const extension = any?.extension;

  const segments: Segment[] = [books ? { origin: "books", text: trimEnd(books) } : { origin: "books", text: null, missing: "pending" }];
  if (folder == null) segments.push(missing("folder", values, results));
  else if (folder) segments.push({ origin: "folder", text: folder });
  segments.push(own ? { origin: kind, text: own.fileName.slice(0, -(own.extension.length + 1)) } : missing(kind, values, results));
  if (extension) segments.push({ origin: "extension", text: `.${extension}` });
  return { segments, separator: any?.separator ?? "/" };
}

export function titleLine(values: TemplateValues, results: PreviewResults): Segment {
  const text = values.chapterTitle.trim() ? results.chapterTitle?.preview : null;
  return text != null ? { origin: "chapterTitle", text } : missing("chapterTitle", values, results);
}

export function segmentLabel(origin: Origin): string {
  if (origin === "books") return "Books folder";
  if (origin === "extension") return "Format";
  return TEMPLATE_LABELS[origin].label;
}

export function missingText(origin: Origin, why: NonNullable<Segment["missing"]>): string {
  if (why === "pending") return "…";
  const name = segmentLabel(origin).toLowerCase();
  return why === "empty" ? `${name} is empty` : `fix the ${name}`;
}
