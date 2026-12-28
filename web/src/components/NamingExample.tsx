import { TEMPLATE_LABELS, missingText, pathLine, segmentLabel, titleLine, type PreviewResults, type Segment, type TemplateValues } from "../namingPreview";

function Block({ segment }: { segment: Segment }) {
  const { origin, text, missing } = segment;
  return (
    <span className={`tpl-block tpl-${origin} ${missing ? "missing" : ""}`}>
      <span className="tpl-caption">
        {origin !== "books" && origin !== "extension" && <span className="tpl-marker">{TEMPLATE_LABELS[origin].marker}</span>}
        {segmentLabel(origin)}
      </span>
      {missing ? <span className="muted">{missingText(origin, missing)}</span> : <code>{text}</code>}
    </span>
  );
}

export function NamingExample({ values, results, booksDraft }: { values: TemplateValues; results: PreviewResults; booksDraft?: string }) {
  const lines = [
    { title: "Book file", ...pathLine("file", values, results, booksDraft) },
    { title: "Split by chapter", ...pathLine("chapterFile", values, results, booksDraft) },
  ];
  return (
    <div className="naming-example" role="group" aria-label="Example">
      {lines.map(({ title, segments, separator }) => (
        <div key={title} role="group" aria-label={title}>
          <h4>{title}</h4>
          <div className="tpl-line">
            {segments.map((s, i) => (
              <span key={s.origin} className="tpl-part">
                <Block segment={s} />
                {segments[i + 1] && segments[i + 1]!.origin !== "extension" && <span className="tpl-sep">{separator}</span>}
              </span>
            ))}
          </div>
        </div>
      ))}
      <div role="group" aria-label="Chapter title">
        <h4>Chapter title</h4>
        <div className="tpl-line">
          <Block segment={titleLine(values, results)} />
        </div>
      </div>
    </div>
  );
}
