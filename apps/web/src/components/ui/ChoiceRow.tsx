import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";

/**
 * Counter choice rows (`brief.md §4.1`):
 * Full-width rows with a sharp square marker (`18×18px`, `2px` frame) and a 45° diagonal tick when checked.
 * Never round radios or square vertical tiles.
 */

function DiagonalTick() {
  return (
    <svg width={12} height={12} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0">
      <path d="M2 6.5L4.5 9L10 2.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  );
}

export function ChoiceSquareMarker({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-[3px] border-2 transition-colors duration-150 ${
        checked ? "border-blue bg-blue text-on-blue" : "border-line-strong bg-canvas text-transparent"
      }`}
    >
      {checked ? <DiagonalTick /> : null}
    </span>
  );
}

export interface ChoiceRowLook {
  label: ReactNode;
  note?: ReactNode;
  meta?: ReactNode;
  selected: boolean;
  disabled?: boolean;
  className?: string;
}

function rowShellClass(selected: boolean, disabled = false, className = "") {
  return (
    "flex w-full min-h-11 items-start justify-between gap-3 rounded-sm border-2 px-3.5 py-2.5 text-start transition-colors duration-150 select-none " +
    (disabled
      ? "cursor-not-allowed border-line bg-disabled text-disabled-text"
      : selected
        ? "cursor-pointer border-blue bg-blue-soft text-fg"
        : "cursor-pointer border-line bg-panel text-fg hover:border-line-strong hover:bg-panel-raised") +
    (className ? ` ${className}` : "")
  );
}

function ChoiceRowBody({ label, note, meta, selected }: ChoiceRowLook) {
  return (
    <>
      <span className="flex min-w-0 flex-1 items-start gap-3">
        <ChoiceSquareMarker checked={selected} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-bold leading-snug">{label}</span>
          {note ? <span className="text-xs font-normal leading-5 text-muted">{note}</span> : null}
        </span>
      </span>
      {meta ? <span className="shrink-0 ps-2 text-xs font-extrabold text-cyan-text price-num">{meta}</span> : null}
    </>
  );
}

export interface ChoiceRowProps extends ChoiceRowLook {
  onSelect: () => void;
  role?: "option" | "radio" | "checkbox";
}

/** Button-based full-width choice row (`brief.md §4.1`). */
export function ChoiceRow({ onSelect, role, disabled = false, className = "", ...look }: ChoiceRowProps) {
  return (
    <button
      type="button"
      role={role}
      aria-selected={role === "option" ? look.selected : undefined}
      aria-checked={role === "radio" || role === "checkbox" ? look.selected : undefined}
      aria-pressed={role === undefined ? look.selected : undefined}
      disabled={disabled}
      onClick={onSelect}
      className={rowShellClass(look.selected, disabled, className)}
    >
      <ChoiceRowBody {...look} disabled={disabled} />
    </button>
  );
}

export interface ChoiceRadioRowProps extends ChoiceRowLook {
  name: string;
  value: string;
  onSelect: () => void;
}

/** Radio-group full-width row with square marker and 45° diagonal tick (`brief.md §4.1`). */
export function ChoiceRadioRow({ name, value, onSelect, disabled = false, className = "", ...look }: ChoiceRadioRowProps) {
  return (
    <label
      className={`${rowShellClass(look.selected, disabled, className)} has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue`}
    >
      <input type="radio" name={name} value={value} checked={look.selected} disabled={disabled} onChange={onSelect} className="sr-only" />
      <ChoiceRowBody {...look} disabled={disabled} />
    </label>
  );
}

export interface ChoiceCheckboxRowProps extends ChoiceRowLook {
  name?: string;
  onChange: (checked: boolean) => void;
}

/** Checkbox full-width row with square marker and 45° diagonal tick (`brief.md §4.1`). */
export function ChoiceCheckboxRow({ name, onChange, disabled = false, className = "", ...look }: ChoiceCheckboxRowProps) {
  return (
    <label
      className={`${rowShellClass(look.selected, disabled, className)} has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue`}
    >
      <input
        type="checkbox"
        name={name}
        checked={look.selected}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="sr-only"
      />
      <ChoiceRowBody {...look} disabled={disabled} />
    </label>
  );
}

export interface ChoiceLinkRowProps extends ChoiceRowLook {
  href: string;
}

/** Link-based full-width choice row (e.g. URL-driven catalog filters). */
export function ChoiceLinkRow({ href, className = "", ...look }: ChoiceLinkRowProps) {
  return (
    <Link href={href} aria-current={look.selected ? "true" : undefined} className={`no-underline ${rowShellClass(look.selected, false, className)}`}>
      <ChoiceRowBody {...look} />
    </Link>
  );
}
