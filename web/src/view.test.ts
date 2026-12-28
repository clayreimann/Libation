import { describe, expect, it } from "vitest";
import { initialView, reduceView, viewHref, type View, type ViewAction } from "./view";

const start = (hash = "#/library") => initialView(hash, null);
const run = (v: View, ...actions: ViewAction[]) => actions.reduce(reduceView, v);

describe("view addresses", () => {
  it("round-trips scope, search, sort and page", () => {
    const v = run(start(), { kind: "search", q: 'author:"le guin" -IsLiberated', scope: "podcasts" }, { kind: "sort", sort: { key: "title", dir: "desc" } }, { kind: "offset", offset: 100 });
    const back = start(viewHref(v));
    expect(back).toMatchObject({ page: "library", scope: "podcasts", q: v.q, input: v.q, sort: v.sort, offset: 100 });
    expect(viewHref(back)).toBe(viewHref(v));
  });

  it("stays short for the plain library and other pages", () => {
    expect(viewHref(start())).toBe("#/library");
    expect(viewHref(run(start("#/library?q=x"), { kind: "url", hash: "#/queue", known: false }))).toBe("#/queue");
  });

  it("ignores nonsense", () => {
    expect(start("#/library?page=-3&sort=nope.up")).toMatchObject({ offset: 0, sort: null });
  });
});

describe("view changes", () => {
  it("keeps the current page and results until typing pauses", () => {
    const typing = run(start("#/library?page=3"), { kind: "type", text: "sha" });
    expect(typing).toMatchObject({ input: "sha", q: "", offset: 100 });
    expect(run(typing, { kind: "typed" })).toMatchObject({ q: "sha", offset: 0, step: false });
  });

  it("a scope link keeps the search and starts at the first page", () => {
    expect(run(start("#/library?q=oz&page=3"), { kind: "url", hash: "#/library/downloaded", known: false })).toMatchObject({ scope: "downloaded", q: "oz", offset: 0 });
  });

  it("coming back from another page returns to the same place", () => {
    const v = run(start("#/library?q=oz&page=3"), { kind: "url", hash: "#/queue", known: false }, { kind: "url", hash: "#/library", known: false });
    expect(v).toMatchObject({ page: "library", q: "oz", offset: 100 });
  });

  it("Back to an address without a search clears it", () => {
    expect(run(start("#/library?q=oz"), { kind: "url", hash: "#/library", known: true })).toMatchObject({ q: "", input: "" });
  });

  it("paging is a step for the Back button, typing is not", () => {
    expect(run(start(), { kind: "offset", offset: 50 }).step).toBe(true);
    expect(run(start(), { kind: "type", text: "a" }, { kind: "typed" }).step).toBe(false);
  });
});
