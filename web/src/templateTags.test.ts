import { describe, expect, it } from "vitest";
import { acceptedBy, groupTags } from "./templateTags";
import type { TemplateTag } from "./api/types";

const tag = (name: string, group: string): TemplateTag => ({ name, group, syntax: `<${name}>`, insert: `<${name}>`, description: name, kinds: ["file"] });

describe("groupTags", () => {
  it("orders known groups, drops empty ones and keeps unknown ones", () => {
    const groups = groupTags([tag("if x", "conditional"), tag("new", "extra"), tag("id", "book")]);
    expect(groups.map((g) => g.title)).toEqual(["Book", "Conditionals", "extra"]);
  });
});

describe("acceptedBy", () => {
  it("names the templates with their markers", () => {
    expect(acceptedBy(["chapterTitle", "chapterFile"])).toBe("C Chapter file, D Chapter title");
    expect(acceptedBy(["folder", "file", "chapterFile", "chapterTitle"])).toBe("All templates");
  });
});
