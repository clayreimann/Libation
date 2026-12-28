import { describe, expect, it, vi } from "vitest";
import { QueryCache } from "./queryCache";

const later = <T>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

describe("QueryCache", () => {
  it("shares a request already on its way", async () => {
    const c = new QueryCache<number>();
    const fetcher = vi.fn(async () => 1);
    expect(await Promise.all([c.load("a", fetcher), c.load("a", fetcher)])).toEqual([1, 1]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(c.peek("a")).toBe(1);
  });

  it("cancels only what is no longer wanted", async () => {
    const c = new QueryCache<number>();
    const signals: AbortSignal[] = [];
    for (const k of ["x@0", "y@0"]) void c.load(k, (s) => (signals.push(s), new Promise(() => undefined)));
    c.abortExcept((k) => k.startsWith("y"));
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
  });

  it("does not keep a result requested before a clear or an update", async () => {
    for (const change of [(c: QueryCache<number>) => c.clear(), (c: QueryCache<number>) => c.update((n) => n)]) {
      const c = new QueryCache<number>();
      const d = later<number>();
      const got = c.load("a", () => d.promise);
      change(c);
      d.resolve(1);
      expect(await got).toBe(1);
      expect(c.peek("a")).toBeUndefined();
    }
  });

  it("ages, expires and drops the oldest", async () => {
    let now = 0;
    const c = new QueryCache<number>(2, () => now);
    await c.load("a", async () => 1);
    now = 50;
    expect([c.isFresh("a", 60), c.isFresh("a", 40)]).toEqual([true, false]);
    await c.load("b", async () => 2);
    await c.load("c", async () => 3);
    expect(c.peek("a")).toBeUndefined();
    c.expire();
    expect([c.peek("b"), c.isFresh("b", 60)]).toEqual([2, false]);
  });

  it("forgets a failure so it can be tried again", async () => {
    const c = new QueryCache<number>();
    await expect(c.load("a", async () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(await c.load("a", async () => 2)).toBe(2);
  });
});
