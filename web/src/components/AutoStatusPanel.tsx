import { useState } from "react";
import { api } from "../api/client";
import type { AutoStatus } from "../api/types";

/** The desktop's Visible Books > "Set 'Downloaded' status automatically": checks the shown books' files, then applies on confirmation. */
export function AutoStatusPanel({ query, total, onApplied }: { query: string; total: number; onApplied: () => void }) {
  const [setDownloaded, setSetDownloaded] = useState(true);
  const [setNotDownloaded, setSetNotDownloaded] = useState(false);
  const [found, setFound] = useState<AutoStatus | null>(null);
  const [capped, setCapped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);

  const reset = () => {
    setFound(null);
    setMsg(null);
  };

  const check = async () => {
    setBusy(true);
    reset();
    try {
      const res = await api.asins({ q: query, trash: false });
      setCapped(res.asins.length < res.total ? `Only the first ${res.asins.length} of ${res.total} shown books were checked (API limit).` : null);
      setFound(await api.autoStatus(res.asins, { setDownloaded, setNotDownloaded, apply: false }));
    } catch (e) {
      setMsg({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!found) return;
    setBusy(true);
    try {
      const r = await api.autoStatus([...found.toDownloaded, ...found.toNotDownloaded], { setDownloaded, setNotDownloaded, apply: true });
      setFound(null);
      setMsg({ text: `Updated ${r.toDownloaded.length + r.toNotDownloaded.length} ${r.toDownloaded.length + r.toNotDownloaded.length === 1 ? "book" : "books"}.`, bad: false });
      onApplied();
    } catch (e) {
      setMsg({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  const changes = found ? found.toDownloaded.length + found.toNotDownloaded.length : 0;
  const plural = (n: number) => `${n} ${n === 1 ? "book" : "books"}`;

  return (
    <div className="auto-status">
      <p className="muted small">Looks for each of the {total} shown books' audio files in the Books folder and sets the download status to match. Nothing changes until you apply.</p>
      <label className="menu-check">
        <input type="checkbox" checked={setDownloaded} onChange={(e) => { setSetDownloaded(e.target.checked); reset(); }} disabled={busy} />
        Mark books whose file is found as 'Downloaded'
      </label>
      <label className="menu-check">
        <input type="checkbox" checked={setNotDownloaded} onChange={(e) => { setSetNotDownloaded(e.target.checked); reset(); }} disabled={busy} />
        Mark books with no file as 'Download pending'
      </label>
      <div className="row">
        {!found ? (
          <button className="primary" onClick={() => void check()} disabled={busy || (!setDownloaded && !setNotDownloaded) || total === 0}>
            {busy ? "Checking..." : "Check files"}
          </button>
        ) : (
          <>
            <button className="primary" onClick={() => void apply()} disabled={busy || changes === 0}>
              {busy ? "Applying..." : `Apply to ${plural(changes)}`}
            </button>
            <button onClick={reset} disabled={busy}>Cancel</button>
          </>
        )}
      </div>
      {found && (
        <p className="small" aria-live="polite">
          {changes === 0
            ? "Every checked book already matches its files."
            : [found.toDownloaded.length > 0 && `${plural(found.toDownloaded.length)} to 'Downloaded'`, found.toNotDownloaded.length > 0 && `${plural(found.toNotDownloaded.length)} to 'Download pending'`].filter(Boolean).join(" and ") + "."}
        </p>
      )}
      {capped && found && <p className="warn-text small">{capped}</p>}
      {msg && <p className={msg.bad ? "error small" : "muted small"}>{msg.text}</p>}
    </div>
  );
}
