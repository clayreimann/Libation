import { fields } from "../searchFields";
import { Popover } from "./Popover";

const examples: [string, string][] = [
  ["jane emma", "Books with both words, or words that start with them, anywhere"],
  ["author:aus", "The keyword narrows a word to one field"],
  ['title:"emma"', "In quotes, whole words only"],
  ["-tags:read", "A minus leaves books out"],
  ["author:austen OR author:eliot", "Either will do; brackets group conditions"],
  ["length:[60 TO 300]", "A range of numbers or days"],
  ["dateAdded:2025", "A year, a month (202506) or a day (20250630)"],
];

export function SyntaxHelp({ onPick }: { onPick: (text: string) => void }) {
  return (
    <Popover label="Syntax" title="Search syntax" className="wide">
      {(close) => (
        <div className="syntax">
          <dl className="small">
            {examples.map(([text, meaning]) => (
              <div key={text}>
                <dt><code>{text}</code></dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
          <h4>Keywords</h4>
          <div className="chips">
            {fields.map((f) => (
              <button
                key={f.name}
                className="chip"
                title={f.hint}
                onClick={() => {
                  onPick(f.kind === "flag" ? `${f.name} ` : `${f.name}:`);
                  close();
                }}
              >
                {f.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </Popover>
  );
}
