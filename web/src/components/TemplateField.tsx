import type { TemplatePreview } from "../api/types";
import { TEMPLATE_LABELS, type TemplateKind } from "../namingPreview";

interface Props {
  id: string;
  kind: TemplateKind;
  value: string;
  error?: string;
  preview?: TemplatePreview;
  onChange: (v: string) => void;
}

export function TemplateField({ id, kind, value, error, preview, onChange }: Props) {
  const { marker, label } = TEMPLATE_LABELS[kind];
  const checked = value.trim() ? preview : undefined;
  return (
    <div className="field wide">
      <label htmlFor={id}>
        <span className={`tpl-marker tpl-${kind}`}>{marker}</span> {label}
      </label>
      <input id={id} type="text" value={value} spellCheck={false} aria-invalid={!!error || checked?.valid === false} onChange={(e) => onChange(e.target.value)} />
      {error && (
        <div className="error small" role="alert">
          {error}
        </div>
      )}
      {checked && !checked.valid && checked.errors.map((m) => (
        <div key={m} className="error small">
          {m}
        </div>
      ))}
      {checked?.warnings.map((m) => (
        <div key={m} className="small warn-text">
          {m}
        </div>
      ))}
    </div>
  );
}
