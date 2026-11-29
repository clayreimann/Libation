import type { Account, AccountScan, ActivityEntry, DaemonLogLine, LogLevel } from "./api/types";

/** What the client keeps of the daemon log; the server keeps 2000 too. */
export const MAX_DAEMON_LOG_LINES = 2000;

/** Adds lines fetched after the last id, without duplicates, oldest first, keeping the newest `cap`. */
export function mergeLogLines(current: DaemonLogLine[], incoming: DaemonLogLine[], cap = MAX_DAEMON_LOG_LINES): DaemonLogLine[] {
  if (incoming.length === 0) return current;
  const last = current.at(-1)?.id ?? 0;
  const fresh = incoming.filter((l) => l.id > last);
  if (fresh.length === 0) return current;
  const all = current.concat(fresh);
  return all.length > cap ? all.slice(all.length - cap) : all;
}

const rank: Record<LogLevel, number> = { info: 0, warning: 1, error: 2 };

/** Lines at or above `level` whose message contains every word of `text`, case-insensitive. */
export function filterLogLines(lines: DaemonLogLine[], level: LogLevel, text: string): DaemonLogLine[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const min = rank[level];
  return lines.filter((l) => rank[l.level] >= min && words.every((w) => l.message.toLowerCase().includes(w)));
}

/** The log as plain text, one line each, for copy and download. */
export function logText(lines: DaemonLogLine[]): string {
  return lines.map((l) => `${l.at} ${l.level.toUpperCase().padEnd(7)} ${l.message}`).join("\n") + (lines.length ? "\n" : "");
}

export const activityFilters = [
  { id: "all", label: "All", kinds: null },
  { id: "scans", label: "Scans", kinds: ["scan", "account"] },
  { id: "downloads", label: "Downloads", kinds: ["liberate", "book"] },
  { id: "problems", label: "Problems", kinds: null },
  { id: "daemon", label: "Daemon", kinds: ["daemon", "queue"] },
] as const;

export type ActivityFilter = (typeof activityFilters)[number]["id"];

export function filterActivity(entries: ActivityEntry[], filter: ActivityFilter): ActivityEntry[] {
  if (filter === "problems") return entries.filter((e) => e.level !== "info");
  const kinds = activityFilters.find((f) => f.id === filter)?.kinds;
  return kinds ? entries.filter((e) => (kinds as readonly string[]).includes(e.kind)) : entries;
}

export type AccountHealth = "ok" | "needsLogin" | "failed" | "unknown";

export interface AccountRow {
  key: string;
  label: string;
  locale: string | null;
  health: AccountHealth;
  libraryScan: boolean;
  lastRun: string | null;
  lastSuccess: string | null;
}

/**
 * One row per account, with how its latest scan went. The scan results name an account by nickname (or a
 * masked login), so they are matched on that; results that match no account still get their own row.
 */
export function accountRows(accounts: Account[], scans: AccountScan[], needingLogin: string[] = []): AccountRow[] {
  const unmatched = [...scans];
  const take = (a: Account) => {
    const i = unmatched.findIndex((s) => !!a.accountName && s.account === a.accountName && (s.locale ?? null) === (a.locale ?? null));
    return i < 0 ? undefined : unmatched.splice(i, 1).at(0);
  };
  const rows: AccountRow[] = accounts.map((a) => {
    const scan = take(a);
    const needs = a.authState === "needsLogin" || needingLogin.includes(a.accountId) || !!scan?.needsLogin;
    return {
      key: `${a.accountId}|${a.locale ?? ""}`,
      label: a.accountName || a.accountId,
      locale: a.locale ?? null,
      health: needs ? "needsLogin" : !scan ? "unknown" : scan.succeeded ? "ok" : "failed",
      libraryScan: a.libraryScan,
      lastRun: scan?.lastRun ?? null,
      lastSuccess: scan?.lastSuccess ?? null,
    };
  });
  for (const s of unmatched)
    rows.push({
      key: `scan|${s.account}|${s.locale ?? ""}`,
      label: s.account,
      locale: s.locale ?? null,
      health: s.needsLogin ? "needsLogin" : s.succeeded ? "ok" : "failed",
      libraryScan: true,
      lastRun: s.lastRun ?? null,
      lastSuccess: s.lastSuccess ?? null,
    });
  return rows;
}

export const healthText: Record<AccountHealth, string> = {
  ok: "Scanned",
  needsLogin: "Needs sign-in",
  failed: "Scan failed",
  unknown: "Not scanned yet",
};

/** The daemon's scan and liberate exit codes in words. */
export function exitText(code: number | null | undefined): { text: string; tone: "ok" | "warn" | "bad" | "muted" } {
  if (code == null) return { text: "not run yet", tone: "muted" };
  if (code === 0) return { text: "succeeded", tone: "ok" };
  if (code === 4) return { text: "some accounts failed", tone: "warn" };
  return { text: `failed (exit code ${code})`, tone: "bad" };
}

/** "just now", "5m ago", "3h ago", "2d ago". */
export function ago(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, Math.round((now.getTime() - t) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

/** "3h 12m" from a start time, for how long the daemon has been up. */
export function uptime(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const mins = Math.max(0, Math.floor((now.getTime() - t) / 60000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}
