import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { api } from "./api/client";
import type { Stats } from "./api/types";
import { AccountsPage } from "./components/AccountsPage";
import { Icon } from "./components/Icon";
import { LibraryPage } from "./components/LibraryPage";
import { NeedsLoginBanner } from "./components/NeedsLoginBanner";
import { QueuePage } from "./components/QueuePage";
import { SettingsPage } from "./components/SettingsPage";
import { StatusPage } from "./components/StatusPage";
import { Sidebar } from "./components/Sidebar";
import { SignInBanner } from "./components/SignInBanner";
import { TabBar } from "./components/TabBar";
import { useLiveStatus } from "./live";
import { isPlain } from "./localFilter";
import { readPref, writePref } from "./prefs";
import type { Route } from "./route";
import { takeReturnHash } from "./signin";
import { loadSort } from "./sort";
import { useQuickFilters } from "./useQuickFilters";
import { initialView, reduceView, viewHref, type View } from "./view";

const SIDEBAR_KEY = "libation.sidebar";

/** Plain words are matched in the browser, so there is little to wait for. */
const TYPING_MS = 300;
const TYPING_PLAIN_MS = 80;
const STATS_MS = 500;

/** Marks history entries whose address says everything about the view, unlike a plain link to a page or scope. */
interface EntryState {
  libation?: true;
}
const entryKnown = () => (window.history.state as EntryState | null)?.libation === true;

const openingView: View = initialView(takeReturnHash() ?? window.location.hash, loadSort());

const pageTitles: Record<Route["page"], string> = { library: "Library", queue: "Queue", status: "Status", accounts: "Accounts", settings: "Settings" };

export function App() {
  const [view, dispatch] = useReducer(reduceView, openingView);
  const { onBookEvent } = useLiveStatus();
  const qf = useQuickFilters();
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsKey, setStatsKey] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(() => readPref(SIDEBAR_KEY) !== false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    const onHash = () => {
      dispatch({ kind: "url", hash: window.location.hash, known: entryKnown() });
      setDrawer(false);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (view.input === view.q) return;
    const t = window.setTimeout(() => dispatch({ kind: "typed" }), isPlain(view.input) ? TYPING_PLAIN_MS : TYPING_MS);
    return () => window.clearTimeout(t);
  }, [view.input, view.q]);

  const href = viewHref(view);
  useEffect(() => {
    if (window.location.hash === href && entryKnown()) return;
    const state: EntryState = { libation: true };
    if (view.step && entryKnown() && window.location.hash !== href) window.history.pushState(state, "", href);
    else window.history.replaceState(state, "", href);
  }, [href, view.step]);

  const refreshStats = useCallback(() => setStatsKey((n) => n + 1), []);
  const statsTimer = useRef<number | undefined>(undefined);
  const refreshStatsSoon = useCallback(() => {
    window.clearTimeout(statsTimer.current);
    statsTimer.current = window.setTimeout(refreshStats, STATS_MS);
  }, [refreshStats]);
  useEffect(() => onBookEvent(refreshStatsSoon), [onBookEvent, refreshStatsSoon]);
  useEffect(() => {
    const ctl = new AbortController();
    api.stats(ctl.signal).then(setStats, () => undefined);
    return () => ctl.abort();
  }, [statsKey]);

  const toggleSidebar = () => {
    if (window.matchMedia("(max-width: 900px)").matches) return setDrawer((d) => !d);
    setSidebarOpen((o) => {
      writePref(SIDEBAR_KEY, !o);
      return !o;
    });
  };

  /** Quick filters and queue hand-offs search all books. */
  const searchAll = (q: string) => dispatch({ kind: "search", q, scope: "all" });

  return (
    <div className={`app ${sidebarOpen ? "" : "sidebar-closed"} ${drawer ? "drawer-open" : ""} page-${view.page}`}>
      {drawer && <div className="backdrop side-backdrop" onClick={() => setDrawer(false)} />}
      <Sidebar route={view} stats={stats} qf={qf} search={view.input} onApplyFilter={searchAll} onNavigate={() => setDrawer(false)} />
      <div className="main-col">
        <SignInBanner page={view.page} />
        <NeedsLoginBanner />
        {view.page === "library" && (
          <LibraryPage
            view={view}
            dispatch={dispatch}
            qf={qf}
            stats={stats}
            onChanged={refreshStats}
            onToggleSidebar={toggleSidebar}
          />
        )}
        {view.page !== "library" && (
          <div className="page">
            <header className="page-head">
              <button className="icon-btn show-narrow" onClick={() => setDrawer(true)} aria-label="Show sidebar">
                <Icon name="menu" />
              </button>
              <h1>{pageTitles[view.page]}</h1>
            </header>
            <div className="page-body">
              {view.page === "queue" && <QueuePage onSearch={searchAll} />}
              {view.page === "status" && <StatusPage />}
              {view.page === "accounts" && <AccountsPage />}
              {view.page === "settings" && <SettingsPage />}
            </div>
          </div>
        )}
      </div>
      <TabBar page={view.page} />
    </div>
  );
}
