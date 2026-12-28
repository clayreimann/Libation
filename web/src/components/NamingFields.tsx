import { useEffect, useState } from "react";
import { api } from "../api/client";
import { TEMPLATE_KINDS } from "../settingsForm";
import { previewRequests, type PreviewResults, type TemplateValues } from "../namingPreview";
import { NamingExample } from "./NamingExample";
import { TemplateField } from "./TemplateField";
import { TemplateTagHelp } from "./TemplateTagHelp";

type Key = keyof typeof TEMPLATE_KINDS;

interface Props {
  values: Record<Key, string>;
  errors: Record<string, string>;
  /** Previews with this book instead of the daemon's sample. */
  asin?: string;
  /** The books folder, when it has unsaved edits. */
  booksDraft?: string;
  onChange: (key: Key, v: string) => void;
}

export function NamingFields({ values, errors, asin, booksDraft, onChange }: Props) {
  const [results, setResults] = useState<PreviewResults>({});
  const [failed, setFailed] = useState<string | null>(null);
  const keys = Object.keys(TEMPLATE_KINDS) as Key[];
  const drafts = Object.fromEntries(keys.map((k) => [TEMPLATE_KINDS[k], values[k]])) as TemplateValues;
  const { folder, file, chapterFile, chapterTitle } = drafts;

  useEffect(() => {
    const ctl = new AbortController();
    const t = window.setTimeout(async () => {
      const requests = previewRequests({ folder, file, chapterFile, chapterTitle }, asin ?? null);
      const settled = await Promise.allSettled(requests.map((r) => api.previewTemplate(r.body, ctl.signal)));
      if (ctl.signal.aborted) return;
      const next: PreviewResults = {};
      let error: string | null = null;
      settled.forEach((s, i) => {
        if (s.status === "fulfilled") next[requests[i]!.kind] = s.value;
        else error = (s.reason as Error).message;
      });
      setResults(next);
      setFailed(error);
    }, 350);
    return () => {
      window.clearTimeout(t);
      ctl.abort();
    };
  }, [folder, file, chapterFile, chapterTitle, asin]);

  return (
    <>
      <NamingExample values={drafts} results={results} booksDraft={booksDraft} />
      {failed && <p className="error small">Preview unavailable: {failed}</p>}
      <div className="fields">
        {keys.map((k) => (
          <TemplateField key={k} id={k} kind={TEMPLATE_KINDS[k]} value={values[k]} error={errors[k]} preview={results[TEMPLATE_KINDS[k]]} onChange={(v) => onChange(k, v)} />
        ))}
      </div>
      <TemplateTagHelp />
    </>
  );
}
