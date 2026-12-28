import { useState } from "react";
import { api } from "../api/client";
import type { TemplateTags } from "../api/types";
import { copyText } from "../rowMenu";
import { acceptedBy, groupTags } from "../templateTags";

export function TemplateTagHelp() {
  const [data, setData] = useState<TemplateTags | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [copied, setCopied] = useState("");

  const load = () => {
    if (data) return;
    setFailed(null);
    api.templateTags().then(setData, (e: Error) => setFailed(e.message));
  };
  const copy = async (text: string) => setCopied((await copyText(text)) ? `Copied ${text}` : "Copy failed");
  const copyButton = (text: string, shown: string) => (
    <button type="button" className="tag-copy" title="Copy" aria-label={`Copy ${shown}`} onClick={() => void copy(text)}>
      <code>{shown}</code>
    </button>
  );

  return (
    <details className="tag-help" onToggle={(e) => e.currentTarget.open && load()}>
      <summary>Available template tags</summary>
      {failed && <p className="error small">Tags unavailable: {failed}</p>}
      {!data && !failed && <p className="muted small">Loading...</p>}
      {data && (
        <>
          <p className="muted small">
            Select a tag to copy it. <span role="status">{copied}</span>
          </p>
          {groupTags(data.tags).map((g) => (
            <div key={g.id} className="tag-group" role="group" aria-label={g.title}>
              <h4>{g.title}</h4>
              {g.id === "conditional" && (
                <>
                  <p className="small">
                    A condition keeps the text between its opening and closing tags only when it holds. Put <code>!</code> after the first <code>&lt;</code> to negate it, as in <code>&lt;!is ...&gt;</code>.
                  </p>
                  <ul className="tag-examples">
                    {data.examples.map((x) => (
                      <li key={x.template}>
                        <span className="small">{x.title} <span className="muted">({acceptedBy([x.kind])})</span></span>
                        {copyButton(x.template, x.template)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <ul>
                {g.tags.map((t) => (
                  <li key={t.name}>
                    {copyButton(t.insert, t.syntax)}
                    <span className="small">{t.description}</span>
                    <span className="small muted">{acceptedBy(t.kinds)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </details>
  );
}
