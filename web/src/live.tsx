import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { api } from "./api/client";
import { isSignedOut } from "./api/http";
import { eventTypes, type ActivityEntry, type InactiveScan, type LocateScan, type QualityScan, type Status } from "./api/types";
import {
  applyQueueEvent,
  applySnapshot,
  applyStatusEvent,
  emptyQueue,
  needsStatusRefetch,
  parseEvent,
  type QueueView,
} from "./events";

/** Everything but the queue, whose progress and log lines arrive many times a second during downloads. */
interface LiveStatus {
  connected: boolean;
  status: Status | null;
  statusError: string | null;
  refreshStatus: () => void;
  setStatus: (s: Status) => void;
  onBookEvent: (fn: BookListener) => () => void;
  onActivity: (fn: (entry: ActivityEntry) => void) => () => void;
}

/** Called with the one book that changed, or without an ASIN when any may have. */
type BookListener = (asin?: string) => void;

interface Live extends LiveStatus {
  queue: QueueView;
  locateScan: LocateScan | null;
  qualityScan: QualityScan | null;
  inactiveScan: InactiveScan | null;
  accountEvents: number;
}

const Ctx = createContext<Live | null>(null);
const StatusCtx = createContext<LiveStatus | null>(null);

const RECONNECT_MS = [1000, 2000, 5000, 15_000, 30_000];
/** Hidden for longer than this, the stream may have died without the browser noticing. */
const HIDDEN_TOO_LONG_MS = 60_000;

/** For components that should not redraw on every queue event. */
export function useLiveStatus(): LiveStatus {
  const v = useContext(StatusCtx);
  if (!v) throw new Error("LiveProvider missing");
  return v;
}

export function useLive(): Live {
  const v = useContext(Ctx);
  if (!v) throw new Error("LiveProvider missing");
  return v;
}

type Action = { kind: "snapshot"; snap: Parameters<typeof applySnapshot>[1] } | { kind: "event"; evt: Parameters<typeof applyQueueEvent>[1] };

function reduce(view: QueueView, a: Action): QueueView {
  return a.kind === "snapshot" ? applySnapshot(view, a.snap) : applyQueueEvent(view, a.evt);
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [locateScan, setLocateScan] = useState<LocateScan | null>(null);
  const [qualityScan, setQualityScan] = useState<QualityScan | null>(null);
  const [inactiveScan, setInactiveScan] = useState<InactiveScan | null>(null);
  const [accountEvents, setAccountEvents] = useState(0);
  const [queue, dispatch] = useReducer(reduce, emptyQueue);
  const bookListeners = useRef(new Set<BookListener>());
  const activityListeners = useRef(new Set<(entry: ActivityEntry) => void>());

  const refreshStatus = useCallback(() => {
    api.status().then(
      (s) => {
        setStatus(s);
        setStatusError(null);
      },
      (e: Error) => setStatusError(e.message),
    );
  }, []);

  const refreshQueue = useCallback(() => {
    api.queue().then(
      (snap) => dispatch({ kind: "snapshot", snap }),
      () => undefined,
    );
  }, []);

  useEffect(() => {
    api.locateScan().then(setLocateScan, () => undefined);
    api.qualityScan().then(setQualityScan, () => undefined);
    api.inactiveScan().then(setInactiveScan, () => undefined);

    let es: EventSource | null = null;
    let opened = false;
    let failures = 0;
    let retry: number | undefined;
    let hiddenAt = 0;

    const refresh = () => {
      refreshStatus();
      refreshQueue();
    };

    const connect = () => {
      window.clearTimeout(retry);
      es?.close();
      const stream = (es = new EventSource("/api/events"));
      stream.onopen = () => {
        failures = 0;
        setConnected(true);
        refresh();
        // events sent while disconnected are lost, so anything may have changed
        if (opened) bookListeners.current.forEach((fn) => fn());
        opened = true;
      };
      stream.onerror = () => {
        setConnected(false);
        // the browser reconnects by itself after a dropped connection, but gives up for good on an error response
        if (stream.readyState !== EventSource.CLOSED || isSignedOut()) return;
        refreshStatus();
        window.clearTimeout(retry);
        retry = window.setTimeout(connect, RECONNECT_MS[Math.min(failures++, RECONNECT_MS.length - 1)]);
      };
      for (const name of eventTypes) stream.addEventListener(name, (msg) => handle(name, msg as MessageEvent<string>));
    };

    const handle = (name: (typeof eventTypes)[number], msg: MessageEvent<string>) => {
      const evt = parseEvent(name, msg.data);
      if (!evt) return;
      setStatus((s) => applyStatusEvent(s, evt));
      dispatch({ kind: "event", evt });
      if (needsStatusRefetch(evt)) refreshStatus();
      if (evt.type === "AccountNeedsLogin") setAccountEvents((n) => n + 1);
      if (evt.type === "LocateScanProgress") {
        setLocateScan(evt.scan);
        if (evt.scan.state !== "running") bookListeners.current.forEach((fn) => fn());
      }
      if (evt.type === "QualityScanProgress") setQualityScan((cur) => ({ ...evt.scan, results: evt.scan.results ?? (evt.scan.state === "running" ? null : cur?.results) }));
      if (evt.type === "InactiveScanProgress") setInactiveScan((cur) => ({ ...evt.scan, results: evt.scan.results ?? (evt.scan.state === "running" ? null : cur?.results) }));
      if (evt.type === "ActivityRecorded") activityListeners.current.forEach((fn) => fn(evt.entry));
      if (evt.type === "BooksRemovedFromAudible") bookListeners.current.forEach((fn) => fn());
      if (evt.type === "BookFinished") bookListeners.current.forEach((fn) => fn(evt.asin));
      if (evt.type === "CycleFinished") bookListeners.current.forEach((fn) => fn());
    };

    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      if (!isSignedOut() && (es?.readyState === EventSource.CLOSED || (hiddenAt && Date.now() - hiddenAt > HIDDEN_TOO_LONG_MS))) connect();
    };

    refresh();
    connect();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearTimeout(retry);
      es?.close();
    };
  }, [refreshQueue, refreshStatus]);

  const onBookEvent = useCallback((fn: BookListener) => {
    bookListeners.current.add(fn);
    return () => void bookListeners.current.delete(fn);
  }, []);

  const onActivity = useCallback((fn: (entry: ActivityEntry) => void) => {
    activityListeners.current.add(fn);
    return () => void activityListeners.current.delete(fn);
  }, []);

  const core = useMemo(
    () => ({ connected, status, statusError, refreshStatus, setStatus, onBookEvent, onActivity }),
    [connected, status, statusError, refreshStatus, onBookEvent, onActivity],
  );
  const value = useMemo(() => ({ ...core, queue, locateScan, qualityScan, inactiveScan, accountEvents }), [core, queue, locateScan, qualityScan, inactiveScan, accountEvents]);
  return (
    <StatusCtx.Provider value={core}>
      <Ctx.Provider value={value}>{children}</Ctx.Provider>
    </StatusCtx.Provider>
  );
}
