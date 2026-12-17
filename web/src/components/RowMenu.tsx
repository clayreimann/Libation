import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { placeMenu, type MenuSections } from "../rowMenu";

interface Props<A extends string> {
  title: string;
  sections: MenuSections<A>;
  /** Viewport point the menu opens at: the pointer for a right-click, the button's corner for the "more" button. */
  at: { x: number; y: number };
  onPick: (id: A) => void;
  onClose: () => void;
}

/** A row's actions, opened from its "more" button or by right-clicking the row. A bottom sheet on phones. */
export function RowMenu<A extends string>({ title, sections, at, onPick, onClose }: Props<A>) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos(placeMenu(at.x, at.y, r.width, r.height, window.innerWidth, window.innerHeight));
    el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [at.x, at.y]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button[role=menuitem]:not(:disabled)") ?? [])];
      const i = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    };
    const onScroll = () => onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScroll);
    };
  }, [onClose]);

  return (
    <>
      <div className="backdrop row-menu-backdrop" onClick={onClose} />
      <div
        ref={ref}
        className="row-menu"
        role="menu"
        aria-label={`Actions for ${title}`}
        style={pos ? { left: pos.left, top: pos.top } : { left: at.x, top: at.y, visibility: "hidden" }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="row-menu-title" title={title}>{title}</div>
        {sections.map((section, i) => (
          <div key={i} role="group">
            {i > 0 && <div className="menu-sep" role="separator" />}
            {section.map((e) => (
              <button
                key={`${e.id}:${e.label}`}
                role="menuitem"
                className={`menu-item ${e.danger ? "danger" : ""}`}
                disabled={e.disabled}
                title={e.title}
                onClick={() => {
                  onClose();
                  onPick(e.id);
                }}
              >
                {e.label}
              </button>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
