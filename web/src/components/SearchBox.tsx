import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { joinChips, splitChips, type Chip } from "../query";
import { suggest, type Suggestion, type ValueIndex } from "../suggest";
import { Icon } from "./Icon";

interface Props {
  value: string;
  placeholder: string;
  values: ValueIndex;
  /** The name to show for an Audible series ID. */
  seriesName: (id: string) => string | undefined;
  inputRef: RefObject<HTMLInputElement | null>;
  onType: (text: string) => void;
  onClear: () => void;
}

/**
 * The search field. Conditions such as author:"Jane Austen" show as chips, the text after them is what is being typed.
 * No suggestion is highlighted until an arrow key is pressed, so Enter keeps what was typed.
 */
export function SearchBox({ value, placeholder, values, seriesName, inputRef, onType, onClear }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  /** The value while it comes from this field's typing; then its last condition may be unfinished. */
  const [typing, setTyping] = useState<string | null>(null);
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);

  const { chips, draft } = useMemo(() => splitChips(value, value !== typing), [value, typing]);
  const items = useMemo(() => (open ? suggest(draft, values) : []), [open, draft, values]);
  const shown = items.length > 0;

  useEffect(() => setActive(-1), [draft]);
  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const type = (others: readonly Chip[], text: string) => {
    const next = joinChips(others, text);
    setTyping(next);
    onType(next);
  };

  const pick = (s: Suggestion) => {
    type(chips, s.text);
    setOpen(!s.done);
    inputRef.current?.focus();
  };

  const without = (chip: Chip) => chips.filter((c) => c !== chip);
  const remove = (chip: Chip) => {
    type(without(chip), draft);
    inputRef.current?.focus();
  };
  const edit = (chip: Chip) => {
    type(without(chip), `${draft && `${draft.trimEnd()} `}${chip.raw}`);
    setOpen(true);
    inputRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const current = items[active];
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp":
        if (!shown) {
          if (e.key === "ArrowUp") return;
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
        return setTyping(null);
      case "Backspace": {
        const last = chips.at(-1);
        if (!last || e.currentTarget.selectionStart !== 0 || e.currentTarget.selectionEnd !== 0) return;
        e.preventDefault();
        return remove(last);
      }
      case "Escape":
        if (shown) {
          // otherwise the browser clears the text as well
          e.preventDefault();
          return setOpen(false);
        }
        if (!draft) e.currentTarget.blur();
    }
  };

  return (
    <div
      className={`searchbox ${chips.length ? "has-chips" : ""}`}
      // the mouse must not take the focus from the text, which would close the list before the click
      onMouseDown={(e) => {
        if (e.target === inputRef.current) return;
        e.preventDefault();
        if (e.target === e.currentTarget) inputRef.current?.focus();
      }}
    >
      <Icon name="search" size={16} />
      {chips.map((c, i) => {
        const { text, name } = chipText(c, seriesName);
        return (
          <span key={`${i}:${c.raw}`} className={`search-chip ${c.negated ? "not" : ""}`}>
            <button className="chip-text" onClick={() => edit(c)} title={`${c.raw} (click to edit)`} aria-label={`Edit ${name}${text}`}>
              {name && <span className="chip-name">{name}</span>}
              <span className="chip-value">{text}</span>
            </button>
            <button className="chip-x" onClick={() => remove(c)} aria-label={`Remove ${name}${text}`}>
              <Icon name="close" size={10} />
            </button>
          </span>
        );
      })}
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
        placeholder={chips.length ? "" : placeholder}
        value={draft}
        ref={inputRef}
        onChange={(e) => {
          setOpen(true);
          type(chips, e.target.value);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setOpen(false);
          setTyping(null);
        }}
      />
      {value && (
        <button className="clear" onClick={onClear} aria-label="Clear search">
          <Icon name="close" size={14} />
        </button>
      )}
      {shown && (
        <ul className="suggestions" role="listbox" id={id} aria-label="Suggestions" ref={listRef}>
          {items.map((s, i) => (
            <li key={`${s.field.name}:${s.label}`} id={`${id}-${i}`} role="option" aria-selected={i === active} className={i === active ? "active" : ""} onClick={() => pick(s)}>
              <span className={s.done ? "s-label" : "s-label s-keyword"}>{s.label}</span>
              <span className="s-detail">{s.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function chipText(c: Chip, seriesName: Props["seriesName"]): { name: string; text: string } {
  if (c.field.kind === "flag") {
    const not = c.negated !== (c.value === "no");
    return { name: "", text: not ? `Not: ${c.field.hint}` : c.field.hint };
  }
  const not = c.negated ? "not " : "";
  const series = c.field.name === "SeriesId" ? seriesName(c.value) : undefined;
  return series ? { name: `${not}series: `, text: series } : { name: `${not}${c.field.name}: `, text: c.value };
}
