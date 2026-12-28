import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { suggest, type Suggestion, type ValueIndex } from "../suggest";
import { Icon } from "./Icon";

const kindLabel: Record<Suggestion["kind"], string> = { field: "Field", author: "Author", narrator: "Narrator", series: "Series", tag: "Tag", category: "Category" };

interface Props {
  value: string;
  placeholder: string;
  invalid: boolean;
  index: ValueIndex;
  inputRef: RefObject<HTMLInputElement | null>;
  onType: (text: string) => void;
  /** Search for what is typed without waiting for a pause. */
  onSubmit: () => void;
  onPick: (text: string) => void;
  onClear: () => void;
}

/** The search field with suggestions. Nothing is highlighted until an arrow key is pressed, so Enter still searches for what was typed. */
export function SearchBox({ value, placeholder, invalid, index, inputRef, onType, onSubmit, onPick, onClear }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const items = useMemo(() => (open && value.trim() ? suggest(value, index) : []), [open, value, index]);
  const shown = items.length > 0;

  useEffect(() => setActive(-1), [value]);
  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (s: Suggestion) => {
    if (s.done) {
      setOpen(false);
      onPick(s.text);
    } else {
      setOpen(true);
      onType(s.text);
    }
    inputRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const current = items[active];
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
        if (!shown) {
          if (e.key === "ArrowUp" || !value.trim()) return;
          e.preventDefault();
          return setOpen(true);
        }
        e.preventDefault();
        // one step past either end is the typed text again
        return setActive((a) => ((a + 1 + (e.key === "ArrowDown" ? 1 : items.length)) % (items.length + 1)) - 1);
      case "Tab":
        if (!current || e.shiftKey) return;
        e.preventDefault();
        return pick(current);
      case "Enter":
        if (current) {
          e.preventDefault();
          return pick(current);
        }
        setOpen(false);
        return onSubmit();
      case "Escape":
        if (shown) {
          // otherwise the browser clears the box as well
          e.preventDefault();
          return setOpen(false);
        }
        if (!value) e.currentTarget.blur();
    }
  };

  return (
    <div className={`searchbox ${invalid ? "invalid" : ""}`}>
      <Icon name="search" size={16} />
      <input
        type="search"
        role="combobox"
        aria-label="Search library"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? id : undefined}
        aria-activedescendant={active >= 0 && shown ? `${id}-${active}` : undefined}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        title="Search (press /)"
        placeholder={placeholder}
        value={value}
        ref={inputRef}
        onChange={(e) => {
          setOpen(true);
          onType(e.target.value);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      />
      {value && (
        <button className="clear" onClick={onClear} aria-label="Clear search">
          <Icon name="close" size={14} />
        </button>
      )}
      {shown && (
        // the mouse must not take the focus, which would close the list before the click
        <ul className="suggestions" role="listbox" id={id} aria-label="Suggestions" ref={listRef} onMouseDown={(e) => e.preventDefault()}>
          {items.map((s, i) => (
            <li key={`${s.kind}:${s.label}`} id={`${id}-${i}`} role="option" aria-selected={i === active} className={i === active ? "active" : ""} onClick={() => pick(s)}>
              <span className="s-label">{s.label}</span>
              <span className="s-detail">{s.kind === "field" ? s.detail : `${kindLabel[s.kind]} · ${s.detail}`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
