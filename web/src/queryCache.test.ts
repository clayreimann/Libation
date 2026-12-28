import { describe, expect, it, vi } from "vitest";
import { QueryCache } from "./queryCache";

describe("QueryCache", () => {
  it("shares a request already on its way", async () => {
    const c = new QueryCache<number>(9);
    const fetcher = vi.fn(async () => 1);
    expect(await Promise.all([c.load("a", fetcher), c.load("a", fetcher)])).toEqual([1, 1]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(c.peek("a")).toBe(1);
  });

  it("cancels only what is no longer wanted", async () => {
    const c = new QueryCache<number>(9);
    const signals: AbortSignal[] = [];
    for (const k of ["x@0", "y@0"]) void c.load(k, (s) => (signals.push(s), new Promise(() => undefined)));
    c.abortExcept((k) => k.startsWith("y"));
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
  });

  it("drops the oldest", async () => {
    const c = new QueryCache<number>(2);
    for (const [i, k] of ["a", "b", "c"].entries()) await c.load(k, async () => i);
    expect([c.peek("a"), c.peek("b"), c.peek("c")]).toEqual([undefined, 1, 2]);
  });

  it("forgets a failure so it can be tried again", async () => {
    const c = new QueryCache<number>(9);
    await expect(c.load("a", async () => Promise.reject(new Error("no")))).rejects.toThrow("no");
    expect(await c.load("a", async () => 2)).toBe(2);
  });
});
