import { expect, it, vi } from "vitest";
import { mayReloadItself, signInAgain, takeReturnHash } from "./signin";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
const MIN = 60_000;
const T = 1e12;

it("comes back to the same place, once", () => {
  const store = memory();
  const reload = vi.fn();
  signInAgain("#/library?page=3", T, store, reload);
  expect(reload).toHaveBeenCalledOnce();
  expect(takeReturnHash(T + MIN, store)).toBe("#/library?page=3");
  expect(takeReturnHash(T + MIN, store)).toBeNull();
});

it("forgets an old place", () => {
  const store = memory();
  signInAgain("#/queue", T, store, () => undefined);
  expect(takeReturnHash(T + 16 * MIN, store)).toBeNull();
});

it("does not reload itself in a loop", () => {
  const store = memory();
  expect(mayReloadItself(T, store)).toBe(true);
  signInAgain("#/library", T, store, () => undefined);
  expect(mayReloadItself(T + MIN, store)).toBe(false);
  expect(mayReloadItself(T + 6 * MIN, store)).toBe(true);
  expect(mayReloadItself(T, undefined)).toBe(false);
});
