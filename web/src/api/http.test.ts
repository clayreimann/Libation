import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" }, ...init });
let http: typeof import("./http");
const fetchMock = vi.fn<typeof fetch>();

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock.mockReset());
  http = await import("./http");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("an expired proxy sign-in", () => {
  it.each([
    ["a redirect", () => Object.defineProperty(new Response(null), "type", { value: "opaqueredirect" })],
    ["a login page", () => new Response("<html>", { headers: { "Content-Type": "text/html; charset=utf-8" } })],
    ["a 401 without the daemon's scheme", () => new Response("", { status: 401 })],
  ])("is recognised from %s", async (_name, response) => {
    const told = vi.fn();
    http.onSignedOut(told);
    fetchMock.mockResolvedValue(response());
    await expect(http.request("GET", "/api/library")).rejects.toBeInstanceOf(http.SignedOutError);
    expect(told).toHaveBeenCalledOnce();
    expect(http.isSignedOut()).toBe(true);
    expect(fetchMock.mock.calls[0]![1]!.redirect).toBe("manual");
  });

  it("is not a daemon that refuses the API token", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 401, headers: { "WWW-Authenticate": "Bearer" } }));
    await expect(http.request("GET", "/api/library")).rejects.toThrow("Unauthorized");
    expect(http.isSignedOut()).toBe(false);
  });
});

describe("retries", () => {
  it("repeats a read that failed on the way", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(new Response("", { status: 502 })).mockResolvedValueOnce(json({ ok: 1 }));
    const got = http.request("GET", "/api/status");
    await vi.runAllTimersAsync();
    expect(await got).toEqual({ ok: 1 });
  });

  it("gives up with a readable message", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const got = expect(http.request("GET", "/api/status")).rejects.toThrow("Can't reach the server");
    await vi.runAllTimersAsync();
    await got;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("never repeats a change", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 503, statusText: "Unavailable" }));
    await expect(http.request("POST", "/api/scan")).rejects.toThrow("503");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("stops when the caller has moved on", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const ctl = new AbortController();
    const got = expect(http.request("GET", "/api/status", undefined, ctl.signal)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10);
    ctl.abort();
    await got;
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
