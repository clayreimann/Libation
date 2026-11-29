import { describe, expect, it } from "vitest";
import type { Account, AccountScan, ActivityEntry, DaemonLogLine } from "./api/types";
import { accountRows, ago, exitText, filterActivity, filterLogLines, logText, mergeLogLines, uptime } from "./status";

const line = (id: number, level: DaemonLogLine["level"] = "info", message = `line ${id}`): DaemonLogLine => ({ id, at: "2026-11-28T10:00:00Z", level, message });

const acct = (accountId: string, accountName: string | null, locale = "us", authState: Account["authState"] = "signedIn"): Account => ({
  accountId,
  accountName,
  locale,
  libraryScan: true,
  authState,
  credentials: "modern",
  additionalLocales: [],
});

const scan = (account: string, succeeded: boolean, needsLogin = false, locale = "us"): AccountScan => ({
  account,
  locale,
  succeeded,
  needsLogin,
  lastRun: "2026-11-28T10:00:00Z",
  lastSuccess: succeeded ? "2026-11-28T10:00:00Z" : null,
});

const entry = (id: number, kind: ActivityEntry["kind"], level: ActivityEntry["level"] = "info"): ActivityEntry => ({ id, at: "2026-11-28T10:00:00Z", kind, level, message: `${kind} ${id}` });

describe("daemon log", () => {
  it("appends only lines newer than the last and keeps the newest", () => {
    const merged = mergeLogLines([line(1), line(2)], [line(2), line(3), line(4)], 3);
    expect(merged.map((l) => l.id)).toEqual([2, 3, 4]);
  });

  it("keeps the same array when nothing is new", () => {
    const current = [line(1)];
    expect(mergeLogLines(current, [line(1)])).toBe(current);
    expect(mergeLogLines(current, [])).toBe(current);
  });

  it("filters by lowest level and every typed word", () => {
    const lines = [line(1, "info", "Scanning Main"), line(2, "warning", "Main throttled"), line(3, "error", "Orig failed")];
    expect(filterLogLines(lines, "warning", "").map((l) => l.id)).toEqual([2, 3]);
    expect(filterLogLines(lines, "info", "main  SCAN").map((l) => l.id)).toEqual([1]);
  });

  it("renders plain text", () => {
    expect(logText([line(1, "warning", "x")])).toBe("2026-11-28T10:00:00Z WARNING x\n");
    expect(logText([])).toBe("");
  });
});

describe("activity", () => {
  const entries = [entry(5, "book", "error"), entry(4, "liberate"), entry(3, "account", "warning"), entry(2, "scan"), entry(1, "daemon")];

  it("groups kinds", () => {
    expect(filterActivity(entries, "all")).toHaveLength(5);
    expect(filterActivity(entries, "scans").map((e) => e.id)).toEqual([3, 2]);
    expect(filterActivity(entries, "downloads").map((e) => e.id)).toEqual([5, 4]);
    expect(filterActivity(entries, "daemon").map((e) => e.id)).toEqual([1]);
    expect(filterActivity(entries, "problems").map((e) => e.id)).toEqual([5, 3]);
  });
});

describe("account rows", () => {
  it("matches scans by nickname and locale, and keeps unmatched scans", () => {
    const rows = accountRows(
      [acct("main@example.com", "Main"), acct("orig@example.com", "Orig", "us", "needsLogin"), acct("new@example.com", null)],
      [scan("Main", true), scan("Orig", false, true), scan("ne***@example.com", false)],
    );
    expect(rows.map((r) => [r.label, r.health])).toEqual([
      ["Main", "ok"],
      ["Orig", "needsLogin"],
      ["new@example.com", "unknown"],
      ["ne***@example.com", "failed"],
    ]);
    expect(rows[0]?.lastSuccess).toBe("2026-11-28T10:00:00Z");
  });

  it("marks accounts the status names as needing sign-in", () => {
    const [row] = accountRows([acct("main@example.com", "Main")], [scan("Main", true)], ["main@example.com"]);
    expect(row?.health).toBe("needsLogin");
  });

  it("does not match a scan from another marketplace", () => {
    const rows = accountRows([acct("main@example.com", "Main", "uk")], [scan("Main", true)]);
    expect(rows.map((r) => r.health)).toEqual(["unknown", "ok"]);
  });
});

describe("words and times", () => {
  it("describes exit codes", () => {
    expect(exitText(null).tone).toBe("muted");
    expect(exitText(0)).toEqual({ text: "succeeded", tone: "ok" });
    expect(exitText(4).tone).toBe("warn");
    expect(exitText(3)).toEqual({ text: "failed (exit code 3)", tone: "bad" });
  });

  it("says how long ago", () => {
    const now = new Date("2026-11-28T12:00:00Z");
    expect(ago("2026-11-28T11:59:50Z", now)).toBe("just now");
    expect(ago("2026-11-28T11:55:00Z", now)).toBe("5m ago");
    expect(ago("2026-11-28T09:00:00Z", now)).toBe("3h ago");
    expect(ago("2026-11-25T12:00:00Z", now)).toBe("3d ago");
    expect(ago(null, now)).toBe("");
  });

  it("formats uptime", () => {
    const now = new Date("2026-11-28T12:00:00Z");
    expect(uptime("2026-11-28T11:48:00Z", now)).toBe("12m");
    expect(uptime("2026-11-28T08:48:00Z", now)).toBe("3h 12m");
    expect(uptime("2026-11-26T08:48:00Z", now)).toBe("2d 3h");
  });
});
