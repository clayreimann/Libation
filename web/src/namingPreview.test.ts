import { describe, expect, it } from "vitest";
import { missingText, pathLine, previewRequests, titleLine, type PreviewResults, type TemplateValues } from "./namingPreview";
import type { TemplatePreview } from "./api/types";

const values: TemplateValues = { folder: "<account nickname>/<id>", file: "<title>", chapterFile: "<ch#>", chapterTitle: "<ch title>" };

const path = (folder: string | null, name: string): TemplatePreview => ({
  valid: true,
  errors: [],
  warnings: [],
  preview: null,
  parts: { booksDir: "/data", folder, fileName: `${name}.m4b`, extension: "m4b", separator: "/" },
});
const invalid: TemplatePreview = { valid: false, errors: ["bad"], warnings: [], preview: null, parts: null };
const results: PreviewResults = {
  folder: path("me/B0", "ignored"),
  file: path("me/B0", "Vol. 1"),
  chapterFile: path("me/B0", "04"),
  chapterTitle: { valid: true, errors: [], warnings: [], preview: "A Flight for Life", parts: null },
};
const texts = (l: ReturnType<typeof pathLine>) => l.segments.map((s) => [s.origin, s.text ?? s.missing]);

describe("previewRequests", () => {
  it("sends the folder draft with file paths only", () => {
    const reqs = previewRequests(values, "B01");
    expect(reqs.map((r) => [r.kind, r.body.folderTemplate])).toEqual([
      ["folder", null],
      ["file", values.folder],
      ["chapterFile", values.folder],
      ["chapterTitle", null],
    ]);
    expect(reqs.every((r) => r.body.asin === "B01")).toBe(true);
  });

  it("skips blank drafts but still sends a blank folder draft", () => {
    const reqs = previewRequests({ ...values, folder: " ", chapterTitle: "" }, null);
    expect(reqs.map((r) => r.kind)).toEqual(["file", "chapterFile"]);
    expect(reqs[0]!.body.folderTemplate).toBe(" ");
  });
});

describe("pathLine", () => {
  it("splits a path by origin, keeping dots and subfolders", () => {
    expect(texts(pathLine("file", values, results))).toEqual([
      ["books", "/data"],
      ["folder", "me/B0"],
      ["file", "Vol. 1"],
      ["extension", ".m4b"],
    ]);
    expect(pathLine("chapterFile", values, results).segments[2]).toEqual({ origin: "chapterFile", text: "04" });
  });

  it("keeps the other segments when one template is invalid", () => {
    expect(texts(pathLine("file", values, { ...results, file: invalid }))).toEqual([
      ["books", "/data"],
      ["folder", "me/B0"],
      ["file", "invalid"],
      ["extension", ".m4b"],
    ]);
    expect(texts(pathLine("file", values, { ...results, folder: invalid, file: path(null, "T") }))[1]).toEqual(["folder", "invalid"]);
  });

  it("marks a blank draft even while an older result is still held", () => {
    expect(texts(pathLine("file", { ...values, folder: "" }, results))[1]).toEqual(["folder", "empty"]);
    expect(missingText("folder", "empty")).toBe("folder template is empty");
  });

  it("drops an empty folder and prefers an unsaved books folder", () => {
    const flat = { folder: path("", "x"), file: path("", "x") };
    expect(texts(pathLine("file", values, flat, "/srv/books/"))).toEqual([
      ["books", "/srv/books"],
      ["file", "x"],
      ["extension", ".m4b"],
    ]);
  });

  it("is pending before the first answer", () => {
    expect(texts(pathLine("file", values, {}))).toEqual([
      ["books", "pending"],
      ["folder", "pending"],
      ["file", "pending"],
    ]);
  });
});

describe("titleLine", () => {
  it("shows the output or why there is none", () => {
    expect(titleLine(values, results).text).toBe("A Flight for Life");
    expect(titleLine(values, { chapterTitle: invalid }).missing).toBe("invalid");
  });
});
