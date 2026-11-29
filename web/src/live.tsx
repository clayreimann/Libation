import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { api } from "./api/client";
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

interface Live {
  connected: boolean;
  status: Status | null;
  statusError: string | null;
  queue: QueueView;
  locateScan: LocateScan | null;
  qualityScan: QualityScan | null;
  inactiveScan: InactiveScan | null;
  accountEvents: number;
  refreshStatus: () => void;
  setStatus: (s: Status) => void;
  onBookEvent: (fn: () => void) => () => void;
  onActivity: (fn: (entry: ActivityEntry) => void) => () => void;
}

const Ctx = createContext<Live | null>(null);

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
  const bookListeners = useRef(new Set<() => void>());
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
    refreshStatus();
    refreshQueue();
    api.locateScan().then(setLocateScan, () => undefined);
    api.qualityScan().then(setQualityScan, () => undefined);
    api.inactiveScan().then(setInactiveScan, () => undefined);

    const es = new EventSource("/api/events");
    es.onopen = () => {
      setConnected(true);
      refreshStatus();
      refreshQueue();
    };
    es.onerror = () => setConnected(false);

    for (const name of eventTypes) {
      es.addEventListener(name, (msg) => {
        const evt = parseEvent(name, (msg as MessageEvent<string>).data);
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
        if (evt.type === "BookFinished" || evt.type === "CycleFinished") bookListeners.current.forEach((fn) => fn());
      });
    }

    return () => {
      es.close();
    };
  }, [refreshQueue, refreshStatus]);

  const onBookEvent = useCallback((fn: () => void) => {
    bookListeners.current.add(fn);
    return () => void bookListeners.current.delete(fn);
  }, []);

  const onActivity = useCallback((fn: (entry: ActivityEntry) => void) => {
    activityListeners.current.add(fn);
    return () => void activityListeners.current.delete(fn);
  }, []);

  const value = useMemo(
    () => ({ connected, status, statusError, queue, locateScan, qualityScan, inactiveScan, accountEvents, refreshStatus, setStatus, onBookEvent, onActivity }),
    [connected, status, statusError, queue, locateScan, qualityScan, inactiveScan, accountEvents, refreshStatus, onBookEvent, onActivity],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
