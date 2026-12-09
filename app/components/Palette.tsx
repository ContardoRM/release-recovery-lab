"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { STATION } from "../../src/strings";
import { filterItems, type PaletteItem } from "../../src/view/palette";
interface Props {
  items: PaletteItem[];
  /** Runs the item with the same handler its button uses. */
  onRun: (id: string) => void;
}
const GROUP_ORDER = ["Navigate", "Simulator", "Debrief"] as const;
/**
 * A picker of simulator actions, opened with Ctrl+K or Cmd+K or with its button.
 * It runs no shell and no AWS command: it only calls the handlers the screen already has.
 * Esc closes it and returns focus to the control that opened it.
 */
export function Palette({ items, onRun }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const uid = useId();
  const shown = filterItems(items, query);
  const index = Math.min(active, Math.max(0, shown.length - 1));
  function openPalette() {
    const a = document.activeElement as HTMLElement | null;
    opener.current = a && a !== document.body ? a : button.current;
    setQuery("");
    setActive(0);
    setOpen(true);
  }
  function close(restore: boolean) {
    setOpen(false);
    if (!restore) return;
    const t = opener.current && document.contains(opener.current) ? opener.current : button.current;
    // Wait for the dialog to unmount so the browser does not move focus back to <body>.
    queueMicrotask(() => t?.focus());
  }
  function run(item: PaletteItem | undefined) {
    if (!item) return;
    setOpen(false);
    onRun(item.id);
  }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) close(true);
        else openPalette();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  function onDialogKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((index + 1) % Math.max(1, shown.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((index - 1 + shown.length) % Math.max(1, shown.length));
    } else if (e.key === "Home" && e.target === input.current && e.ctrlKey) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "Enter" && e.target === input.current) {
      e.preventDefault();
      run(shown[index]);
    } else if (e.key === "Tab") {
      // Keep focus inside the dialog: the input and the close button.
      const order = [input.current, closeBtn.current].filter(Boolean) as HTMLElement[];
      const i = order.indexOf(document.activeElement as HTMLElement);
      const next = order[(i + (e.shiftKey ? -1 : 1) + order.length) % order.length];
      e.preventDefault();
      next?.focus();
    }
  }
  const optId = (i: number) => `${uid}-opt-${i}`;
  return (
    <>
      <button
        ref={button}
        type="button"
        className="palette-btn"
        onClick={openPalette}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        data-testid="palette-open"
      >
        <span>{STATION.commands}</span>
        <kbd className="palette-kbd" aria-hidden="true">{STATION.paletteHotkey}</kbd>
      </button>
      {open &&
        createPortal(
          <div className="palette-scrim" data-testid="palette-scrim" onMouseDown={(e) => e.target === e.currentTarget && close(true)}>
            <div className="palette" role="dialog" aria-modal="true" aria-labelledby={`${uid}-t`} onKeyDown={onDialogKey} data-testid="palette">
              <div className="palette-head">
                <h2 id={`${uid}-t`}>{STATION.paletteTitle}</h2>
                <button ref={closeBtn} type="button" className="palette-close" onClick={() => close(true)} data-testid="palette-close">
                  {STATION.paletteClose} <kbd aria-hidden="true">Esc</kbd>
                </button>
              </div>
              <input
                ref={input}
                className="palette-input"
                role="combobox"
                aria-expanded="true"
                aria-controls={`${uid}-list`}
                aria-activedescendant={shown.length ? optId(index) : undefined}
                aria-autocomplete="list"
                aria-label={STATION.paletteLabel}
                placeholder={STATION.paletteLabel}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                autoComplete="off"
                spellCheck={false}
                data-testid="palette-input"
              />
              <ul id={`${uid}-list`} role="listbox" aria-label={STATION.paletteTitle} className="palette-list" data-testid="palette-list">
                {GROUP_ORDER.map((g) => {
                  const rows = shown.map((it, i) => ({ it, i })).filter((r) => r.it.group === g);
                  if (!rows.length) return null;
                  return rows.map(({ it, i }, n) => (
                    <li
                      key={it.id}
                      id={optId(i)}
                      role="option"
                      aria-selected={i === index}
                      className="palette-item"
                      data-active={i === index}
                      data-group-start={n === 0}
                      data-group={g}
                      data-testid={`palette-item-${it.id}`}
                      onMouseMove={() => setActive(i)}
                      onClick={() => run(it)}
                    >
                      <span className="palette-label">{it.label}</span>
                      {it.hint && <span className="palette-hint">{it.hint}</span>}
                    </li>
                  ));
                })}
              </ul>
              {shown.length === 0 && <p className="palette-empty" role="status">{STATION.paletteEmpty}</p>}
              <p className="palette-note">{STATION.paletteNote}</p>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
