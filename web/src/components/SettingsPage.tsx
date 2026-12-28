import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api/client";
import type { Settings } from "../api/types";
import { GROUPS, FIXUP_DEPENDENTS, TEMPLATE_KINDS, booksFixedByEnvironment, buildPatch, toDraft, withTokenClear, type Draft } from "../settingsForm";
import { AbsSettings } from "./AbsSettings";
import { FieldInput } from "./FieldInput";
import { NamingFields } from "./NamingFields";
import { previewBook, setPreviewBook, type PreviewBook } from "../templatePreview";

export function SettingsPage() {
  const [saved, setSaved] = useState<Draft | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [restart, setRestart] = useState<string[]>([]);
  const [booksLocked, setBooksLocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [clearToken, setClearToken] = useState(false);
  const [section, setSection] = useState("s-folders");
  const [preview, setPreview] = useState<PreviewBook | null>(previewBook);

  const load = (s: Settings) => {
    const d = toDraft(s);
    setSettings(s);
    setSaved(d);
    setDraft(d);
    setClearToken(false);
  };

  useEffect(() => {
    api.settings().then(load, (e: Error) => setLoadError(e.message));
  }, []);

  const ready = !!settings;
  useEffect(() => {
    if (ready && preview) document.getElementById("s-naming")?.scrollIntoView({ block: "start" });
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const skip = useMemo(() => (booksLocked ? new Set(["books"]) : new Set<string>()), [booksLocked]);
  const built = useMemo(() => (saved ? withTokenClear(buildPatch(saved, draft, skip), clearToken) : null), [saved, draft, skip, clearToken]);

  if (loadError) return <p className="error">{loadError}</p>;
  if (!saved || !settings || !built) return <p className="muted">Loading...</p>;

  const set = (key: string, v: string | boolean) => {
    setDraft((d) => ({ ...d, [key]: v }));
    setErrors((e) => {
      if (!(key in e)) return e;
      const { [key]: _, ...rest } = e;
      return rest;
    });
    setDone(false);
  };

  const dirty = built.changed.length > 0;
  const localErrors = built.errors;
  const shown = { ...localErrors, ...errors };

  const save = async () => {
    if (Object.keys(localErrors).length > 0) {
      setErrors(localErrors);
      return;
    }
    setSaving(true);
    setFormError(null);
    setErrors({});
    setDone(false);
    try {
      const res = await api.patchSettings(built.patch);
      load(res);
      setRestart(res.restartRequired ?? []);
      setDone(true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 400 && e.detail.fields) {
        const locked = booksFixedByEnvironment(e.detail.fields);
        const { books: _, ...rest } = e.detail.fields;
        const fields = locked ? rest : e.detail.fields;
        if (locked) {
          setBooksLocked(true);
          setDraft((d) => ({ ...d, books: saved.books! }));
        }
        setErrors(fields);
        setFormError(Object.keys(fields).length > 0 ? e.message : null);
      } else {
        setFormError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setSaving(false);
    }
  };

  const fixupOff = draft["download.allowLibationFixup"] !== true;
  const sections = [
    { id: "s-folders", title: "Folders" },
    { id: "s-naming", title: "File naming" },
    ...GROUPS.map((g) => ({ id: `s-${g.id}`, title: g.title })),
    { id: "s-abs", title: "Audiobookshelf" },
  ];
  const jump = (id: string) => {
    setSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const { folders } = settings;

  return (
    <div className="settings-layout">
    <nav className="settings-nav" aria-label="Settings sections">
      {sections.map((x) => (
        <button key={x.id} type="button" className={`side-item ${section === x.id ? "current" : ""}`} onClick={() => jump(x.id)}>
          {x.title}
        </button>
      ))}
    </nav>
    <form
      className="settings"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && !saving) void save();
      }}
    >
      <p>
        Accounts are managed on the <a href="#/accounts">Accounts</a> page. Changes apply to the next book, not to jobs already running.
      </p>

      <section id="s-folders">
        <h3>Folders</h3>
        <div className="fields">
          <div className="field wide">
            <label htmlFor="s-books">Books folder</label>
            <input id="s-books" type="text" value={String(draft.books)} readOnly={booksLocked} aria-invalid={!!shown.books && !booksLocked} onChange={(e) => set("books", e.target.value)} />
            {booksLocked && <div className="muted small">Fixed by the LIBATION_BOOKS_DIR environment variable on the daemon; change that instead.</div>}
            {!booksLocked && shown.books && (
              <div className="error small" role="alert">
                {shown.books}
              </div>
            )}
            {!folders.books.exists && <div className="warn-text small">This folder does not exist yet.</div>}
            {folders.books.exists && !folders.books.writable && <div className="error small">This folder is not writable.</div>}
          </div>
          <div className="field wide">
            <label htmlFor="s-inProgress">Working folder</label>
            <input id="s-inProgress" type="text" value={String(draft.inProgress)} aria-invalid={!!shown.inProgress} onChange={(e) => set("inProgress", e.target.value)} />
            <div className="muted small">Empty resets to the default.</div>
            {shown.inProgress && (
              <div className="error small" role="alert">
                {shown.inProgress}
              </div>
            )}
          </div>
        </div>
      </section>

      <section id="s-naming">
        <h3>File naming</h3>
        {preview && (
          <p className="muted small">
            Previewing with <strong>{preview.title}</strong>.{" "}
            <button type="button" className="linklike" onClick={() => { setPreviewBook(null); setPreview(null); }}>
              Use the sample book
            </button>
          </p>
        )}
        <NamingFields
          values={Object.fromEntries(Object.keys(TEMPLATE_KINDS).map((k) => [k, String(draft[k])])) as Record<keyof typeof TEMPLATE_KINDS, string>}
          errors={shown}
          asin={preview?.asin}
          booksDraft={draft.books !== saved.books ? String(draft.books) : undefined}
          onChange={set}
        />
      </section>

      {GROUPS.map((g) => (
        <section key={g.id} id={`s-${g.id}`}>
          <h3>{g.title}</h3>
          <div className="fields">
            {g.fields.map((f) => (
              <FieldInput key={f.key} field={f} draft={draft} errors={shown} disabled={fixupOff && FIXUP_DEPENDENTS.includes(f.key)} set={set} />
            ))}
          </div>
        </section>
      ))}

      <div id="s-abs" />
      <AbsSettings settings={settings} draft={draft} errors={shown} clearToken={clearToken} set={set} setClearToken={(v) => { setClearToken(v); setDone(false); }} />

      <div className="savebar">
        <button type="submit" className="primary" disabled={!dirty || saving}>
          {saving ? "Saving..." : "Save"}
        </button>
        <button type="button" disabled={!dirty || saving} onClick={() => { setDraft(saved); setClearToken(false); setErrors({}); setFormError(null); }}>
          Discard changes
        </button>
        {done && !dirty && <span className="muted" role="status">Saved.</span>}
        {formError && (
          <span className="error" role="alert">
            {formError}
          </span>
        )}
        {restart.length > 0 && <span className="warn-text">Restart the daemon for: {restart.join(", ")}.</span>}
      </div>
    </form>
    </div>
  );
}
