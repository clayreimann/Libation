import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { Account, Activity, DaemonLogLine, LogLevel } from "../api/types";
import { formatTime, humanize, shortTime } from "../format";
import { useLive } from "../live";
import { readPref, writePref } from "../prefs";
import { routeHref } from "../route";
import {
  accountRows,
  activityFilters,
  ago,
  exitText,
  filterActivity,
  filterLogLines,
  healthText,
  logText,
  mergeLogLines,
  uptime,
  type ActivityFilter,
} from "../status";

const TAB_KEY = "libation.status.tab";
const LOG_POLL_MS = 3000;

type Tab = "activity" | "log";

function useNow(ms: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

function DaemonCard({ activity, now }: { activity: Activity | null; now: Date }) {
  const { status, statusError, connected, setStatus } = useLive();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const run = async (kind: "scan" | "liberate") => {
    setBusy(true);
    setMessage(null);
    try {
      setStatus(await (kind === "scan" ? api.scan() : api.liberate()));
      setMessage({ text: kind === "scan" ? "Scan requested." : "Scan and liberate requested.", error: false });
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };

  const scan = exitText(status?.scanExitCode);
  const scanBlocked = status?.scanExitCode != null && status.scanExitCode !== 0 && status.scanExitCode !== 4;
  const liberate = scanBlocked ? { text: "skipped, the last scan failed", tone: "warn" as const } : exitText(status?.liberateExitCode);
  const working = !!status && status.state !== "idle";

  return (
    <section className="card status-card">
      <header className="status-card-head">
        <h2>Daemon</h2>
        {status ? <span className={`pill ${working ? "state-working" : "state-idle"}`}>{humanize(status.state)}</span> : <span className="pill bad">{statusError ?? "Connecting..."}</span>}
      </header>
      <dl className="status-facts">
        <dt>Version</dt>
        <dd>{status?.version ?? "unknown"}</dd>
        <dt>Up for</dt>
        <dd title={activity ? formatTime(activity.startedAt) : undefined}>{activity ? uptime(activity.startedAt, now) : "..."}</dd>
        <dt>Last scan</dt>
        <dd>
          {status?.lastRun ? <span title={formatTime(status.lastRun)}>{ago(status.lastRun, now)}</span> : "never"}
          {status?.lastRun && <span className={`tone-${scan.tone}`}> · {scan.text}</span>}
        </dd>
        <dt>Last download run</dt>
        <dd className={`tone-${liberate.tone}`}>{liberate.text}</dd>
        <dt>Last full success</dt>
        <dd title={status?.lastSuccess ? formatTime(status.lastSuccess) : undefined}>{status?.lastSuccess ? ago(status.lastSuccess, now) : "never"}</dd>
        <dt>Next run</dt>
        <dd>{status?.nextRun ? shortTime(status.nextRun, now) : working ? "after this one" : "not scheduled"}</dd>
        <dt>Live updates</dt>
        <dd className={connected ? "tone-ok" : "tone-bad"}>{connected ? "connected" : "disconnected"}</dd>
      </dl>
      <div className="row status-actions-row">
        <button onClick={() => run("scan")} disabled={busy || working}>
          Scan now
        </button>
        <button onClick={() => run("liberate")} disabled={busy || working}>
          Scan + liberate
        </button>
        {message && <span className={message.error ? "error small" : "muted small"}>{message.text}</span>}
      </div>
    </section>
  );
}

function AccountsCard({ activity, now }: { activity: Activity | null; now: Date }) {
  const { status, accountEvents } = useLive();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctl = new AbortController();
    api.accounts(ctl.signal).then(
      (a) => {
        setAccounts(a);
        setError(null);
      },
      (e: Error) => !ctl.signal.aborted && setError(e.message),
    );
    return () => ctl.abort();
  }, [accountEvents, activity?.accounts]);

  const rows = useMemo(() => accountRows(accounts ?? [], activity?.accounts ?? [], status?.accountsNeedingLogin ?? []), [accounts, activity, status]);
  const needing = rows.filter((r) => r.health === "needsLogin").length;

  return (
    <section className="card status-card">
      <header className="status-card-head">
        <h2>Accounts</h2>
        {needing > 0 ? <span className="pill bad">{needing} need sign-in</span> : rows.length > 0 && <span className="pill ok">OK</span>}
      </header>
      {error && <p className="error small">{error}</p>}
      {!error && rows.length === 0 && <p className="muted small">{accounts ? "No accounts yet." : "Loading..."}</p>}
      <ul className="status-accounts">
        {rows.map((r) => (
          <li key={r.key}>
            <span className={`dot ${r.health === "ok" ? "ok" : r.health === "unknown" ? "idle" : "bad"}`} />
            <span className="status-account-name">
              {r.label}
              {r.locale && <span className="muted"> · {r.locale}</span>}
              {!r.libraryScan && <span className="muted"> · not scanned</span>}
            </span>
            <span className={`small ${r.health === "ok" ? "muted" : r.health === "unknown" ? "muted" : "error"}`} title={r.lastRun ? `Last scan ${formatTime(r.lastRun)}` : undefined}>
              {healthText[r.health]}
              {r.lastRun && r.health !== "unknown" && <> {ago(r.lastRun, now)}</>}
            </span>
          </li>
        ))}
      </ul>
      {needing > 0 && (
        <a className="small" href={routeHref({ page: "accounts" })}>
          Sign in on the Accounts page
        </a>
      )}
    </section>
  );
}

function QueueCard() {
  const { queue } = useLive();
  const working = queue.jobs.filter((j) => j.state === "working");
  const queued = queue.jobs.length - working.length;
  return (
    <section className="card status-card">
      <header className="status-card-head">
        <h2>Downloads</h2>
        {queue.paused ? <span className="pill warn">Paused</span> : working.length ? <span className="pill state-working">Working</span> : <span className="pill">Idle</span>}
      </header>
      {working.length === 0 && <p className="muted small">Nothing downloading right now.</p>}
      <ul className="status-jobs">
        {working.map((j) => {
          const pct = queue.progress[j.id];
          return (
            <li key={j.id}>
              <span className="status-job-title">{j.title}</span>
              <span className="muted small">{pct != null ? `${pct}%` : "starting"}</span>
              {pct != null && (
                <div className="bar thin">
                  <div style={{ width: `${pct}%` }} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {(queue.pending.length > 0 || queue.waiting) && <p className="tone-warn small">{queue.waiting ? `Waiting: ${humanize(queue.waiting.reason)}` : `${queue.pending.length} waiting for a decision`}</p>}
      <dl className="status-facts">
        <dt>Queued</dt>
        <dd>{queued}</dd>
        <dt>Finished this run</dt>
        <dd>{queue.stats.completed}</dd>
        <dt>Failed this run</dt>
        <dd className={queue.stats.errors > 0 ? "tone-bad" : undefined}>{queue.stats.errors}</dd>
      </dl>
      <a className="small" href={routeHref({ page: "queue" })}>
        Open the queue
      </a>
    </section>
  );
}

function ActivityFeed({ activity, error, now }: { activity: Activity | null; error: string | null; now: Date }) {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const entries = useMemo(() => filterActivity(activity?.entries ?? [], filter), [activity, filter]);

  return (
    <div>
      <div className="chips status-filters" role="group" aria-label="Show">
        {activityFilters.map((f) => (
          <button key={f.id} className={`chip ${filter === f.id ? "active" : ""}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {!activity && !error && <p className="muted">Loading activity...</p>}
      {activity && entries.length === 0 && <p className="muted">Nothing here yet.</p>}
      <ol className="activity">
        {entries.map((e) => (
          <li key={e.id} className={`level-${e.level}`}>
            <span className={`activity-mark kind-${e.kind}`} aria-hidden />
            <span className="activity-message">{e.message}</span>
            <time className="activity-time" dateTime={e.at} title={formatTime(e.at)}>
              {ago(e.at, now) === "just now" ? "just now" : shortTime(e.at, now)}
            </time>
          </li>
        ))}
      </ol>
    </div>
  );
}

function LogView() {
  const [lines, setLines] = useState<DaemonLogLine[]>([]);
  const [dropped, setDropped] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState<LogLevel>("info");
  const [text, setText] = useState("");
  const [follow, setFollow] = useState(true);
  const [copied, setCopied] = useState(false);
  const lastId = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const poll = useCallback(async (signal?: AbortSignal) => {
    try {
      const log = await api.logs({ after: lastId.current, limit: 2000 }, signal);
      if (log.lastId < lastId.current) {
        // The daemon restarted: its ids start again.
        lastId.current = 0;
        setLines(log.lines);
      } else setLines((cur) => mergeLogLines(cur, log.lines));
      lastId.current = log.lastId;
      setDropped(log.dropped);
      setError(null);
    } catch (e) {
      if (!signal?.aborted) setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const ctl = new AbortController();
    void poll(ctl.signal);
    if (!follow) return () => ctl.abort();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void poll(ctl.signal);
    }, LOG_POLL_MS);
    return () => {
      ctl.abort();
      window.clearInterval(t);
    };
  }, [follow, poll]);

  const shown = useMemo(() => filterLogLines(lines, level, text), [lines, level, text]);

  useLayoutEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [shown]);

  const onScroll = () => {
    const el = box.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(logText(shown));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("The browser did not allow copying; use Download.");
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([logText(shown)], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `libationd-${new Date().toISOString().replace(/[:.]/g, "-")}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="daemon-log-wrap">
      <div className="row log-tools">
        <select value={level} onChange={(e) => setLevel(e.target.value as LogLevel)} aria-label="Lowest level">
          <option value="info">All levels</option>
          <option value="warning">Warnings and errors</option>
          <option value="error">Errors only</option>
        </select>
        <input type="search" placeholder="Filter the log" value={text} onChange={(e) => setText(e.target.value)} aria-label="Filter the log" />
        <label className="small">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Live
        </label>
        <button className="subtle" onClick={copy} disabled={shown.length === 0}>
          {copied ? "Copied" : "Copy"}
        </button>
        <button className="subtle" onClick={download} disabled={shown.length === 0}>
          Download
        </button>
      </div>
      {error && <p className="error small">{error}</p>}
      <p className="muted small">
        Since libationd started, information and above. {shown.length === lines.length ? `${lines.length} lines` : `${shown.length} of ${lines.length} lines`}
        {dropped > 0 && `, ${dropped} older lines no longer kept`}. The full log is Log.log in LibationFiles.
      </p>
      <div className="log daemon-log" ref={box} onScroll={onScroll} role="log" aria-label="Daemon log">
        {shown.length === 0 && <span className="muted">{lines.length ? "No lines match." : "No log lines yet."}</span>}
        {shown.map((l) => (
          <div key={l.id} className={`log-line level-${l.level}`}>
            <span className="log-time">{new Date(l.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span> {l.message}
          </div>
        ))}
      </div>
    </div>
  );
}

export function StatusPage() {
  const { onActivity } = useLive();
  const [activity, setActivity] = useState<Activity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(() => (readPref(TAB_KEY) === "log" ? "log" : "activity"));
  const now = useNow(30000);
  const refetch = useRef<number | null>(null);

  const load = useCallback((signal?: AbortSignal) => {
    api.activity({ limit: 500 }, signal).then(
      (a) => {
        setActivity(a);
        setError(null);
      },
      (e: Error) => !signal?.aborted && setError(e.message),
    );
  }, []);

  useEffect(() => {
    const ctl = new AbortController();
    load(ctl.signal);
    return () => ctl.abort();
  }, [load]);

  useEffect(
    () =>
      onActivity((entry) => {
        setActivity((a) => (a && !a.entries.some((e) => e.id === entry.id) ? { ...a, entries: [entry, ...a.entries] } : a));
        if (entry.kind === "scan" || entry.kind === "account") {
          if (refetch.current) window.clearTimeout(refetch.current);
          refetch.current = window.setTimeout(() => load(), 500);
        }
      }),
    [onActivity, load],
  );

  const pick = (t: Tab) => {
    setTab(t);
    writePref(TAB_KEY, t);
  };

  return (
    <div className="status-page">
      <div className="status-grid">
        <DaemonCard activity={activity} now={now} />
        <AccountsCard activity={activity} now={now} />
        <QueueCard />
      </div>
      <div className="seg-tabs status-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "activity"} className={tab === "activity" ? "active" : ""} onClick={() => pick("activity")}>
          Activity
        </button>
        <button role="tab" aria-selected={tab === "log"} className={tab === "log" ? "active" : ""} onClick={() => pick("log")}>
          Log
        </button>
      </div>
      {tab === "activity" ? <ActivityFeed activity={activity} error={error} now={now} /> : <LogView />}
    </div>
  );
}
