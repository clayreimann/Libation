import { describe, expect, it } from "vitest";
import type { WholeLibrary } from "./api/types";
import { LibraryStore } from "./libraryStore";
import { testBook } from "./testBook";

function setup(inTrash = false) {
  const reads: { ok: (l: WholeLibrary) => void; fail: (e: Error) => void }[] = [];
  let now = 0;
  const store = new LibraryStore(() => new Promise((ok, fail) => reads.push({ ok, fail })), inTrash, () => now);
  const lib = (...asins: string[]): WholeLibrary => ({ books: asins.map((a) => testBook(a)), parents: [] });
  const tick = () => new Promise((r) => setTimeout(r));
  const shown = () => store.get().library?.books.map((b) => b.asin + b.tags).join(" ");
  return { reads, store, lib, tick, shown, at: (ms: number) => (now = ms) };
}

describe("LibraryStore", () => {
  it("reads once, and again only when old", async () => {
    const { reads, store, lib, tick, shown, at } = setup();
    store.refreshIfOlderThan(100);
    store.refreshIfOlderThan(100);
    expect(reads).toHaveLength(1);
    reads[0]!.ok(lib("a"));
    await tick();
    expect(shown()).toBe("a");
    at(99);
    store.refreshIfOlderThan(100);
    expect(reads).toHaveLength(1);
    at(100);
    store.refreshIfOlderThan(100);
    expect(reads).toHaveLength(2);
  });

  it("reads again after a refresh asked for while one was running", async () => {
    const { reads, store, lib, tick, shown } = setup();
    const done = store.refresh();
    void store.refresh();
    void store.refresh();
    reads[0]!.ok(lib("old"));
    await tick();
    expect(reads).toHaveLength(2);
    reads[1]!.ok(lib("new"));
    await done;
    expect(shown()).toBe("new");
  });

  it("keeps the library and says why when a read fails, then recovers", async () => {
    const { reads, store, lib, tick, shown } = setup();
    void store.refresh();
    reads[0]!.ok(lib("a"));
    await tick();
    void store.refresh();
    reads[1]!.fail(new Error("down"));
    await tick();
    expect(shown()).toBe("a");
    expect(store.get().error).toBe("down");
    store.refreshIfOlderThan(1000);
    reads[2]!.ok(lib("b"));
    await tick();
    expect(store.get()).toMatchObject({ error: null });
    expect(shown()).toBe("b");
  });

  it("changes, adds and removes single books, also under a running read", async () => {
    const { reads, store, lib, tick, shown } = setup();
    void store.refresh();
    reads[0]!.ok(lib("a", "b"));
    await tick();
    store.put(testBook("b", { tags: "!" }));
    store.put(testBook("c"));
    expect(shown()).toBe("a b! c");
    void store.refresh();
    store.put(testBook("a", { inTrash: true }));
    expect(shown()).toBe("b! c");
    reads[1]!.ok(lib("a", "b", "c"));
    await tick();
    expect(shown()).toBe("b c");
  });

  it("holds trashed books only in the trash", async () => {
    const { reads, store, lib, tick, shown } = setup(true);
    void store.refresh();
    reads[0]!.ok(lib());
    await tick();
    store.put(testBook("a"));
    store.put(testBook("t", { inTrash: true }));
    expect(shown()).toBe("t");
    store.put(testBook("t"));
    expect(shown()).toBe("");
  });
});
