"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ICON_STROKE } from "@/components/ds/variants";

const SEARCH_DELAY_MS = 350;

interface SearchBoxProps {
  fill?: boolean;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** A name a screen can find the input by (`data-focus`), for a keyboard shortcut that jumps to it. */
  focusKey?: string;
  /**
   * Enter reports the text at once (without waiting for the pause). Returning true means the text was used (an item was added from a
   * scanned code): the box then empties and keeps the focus.
   */
  onEnter?: (text: string) => Promise<boolean> | boolean;
}

/** A search input that reports after the person stops typing (one request, not one per key). */
export function SearchBox({ label, value, onChange, focusKey, onEnter, fill }: SearchBoxProps) {
  const t = useTranslations("ds");
  const input = useRef<HTMLInputElement>(null);
  const revision = useRef(0);
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; }, [onChange]);
  const [text, setText] = useState(value);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    revision.current++;
    window.clearTimeout(timer.current);
  }, []);

  function type(next: string) {
    revision.current++;
    setText(next);
    window.clearTimeout(timer.current);
    if (!next) onChange("");
    else timer.current = window.setTimeout(() => latest.current(next.trim()), SEARCH_DELAY_MS);
  }

  async function enter() {
    window.clearTimeout(timer.current);
    const typed = text.trim();
    const current = ++revision.current;
    if (onEnter) input.current?.select();
    const used = await onEnter?.(typed);
    // A slow scan may complete after the operator starts typing the next barcode.
    if (current !== revision.current) return;
    if (used) setText("");
    const next = used ? "" : typed;
    if (next !== value) latest.current(next);
  }

  return (
    <div className={`relative w-full min-w-0 ${fill ? "" : "md:w-72"}`}>
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-text-3">
        <Search className="size-4" strokeWidth={ICON_STROKE} />
      </span>
      <input
        ref={input}
        type="search"
        enterKeyHint="search"
        aria-label={label}
        placeholder={label}
        value={text}
        data-focus={focusKey}
        onChange={(event) => type(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
          if (!onEnter && event.currentTarget.form) return;
          event.preventDefault();
          if (!event.repeat) void enter();
        }}
        className="min-h-[44px] w-full min-w-0 rounded-xl border border-border-strong/80 bg-surface ps-9 pe-11 [&::-webkit-search-cancel-button]:hidden text-body text-text shadow-2xs placeholder:text-text-3 transition-all duration-200 ease-standard hover:border-text-3 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus md:h-11"
      />
      {text && (
        <button type="button" className="absolute inset-y-0 end-0 grid w-11 place-items-center rounded-xl text-text-2 transition-colors hover:bg-primary-soft hover:text-link focus-visible:outline-2 focus-visible:outline-focus"
          aria-label={t("clear") + " · " + label} title={t("clear")}
          onClick={() => { type(""); input.current?.focus(); }}>
          <X className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

interface FilterSelectProps<V extends string> {
  label: string;
  value: V;
  onChange: (value: V) => void;
  options: readonly { value: V; label: string }[];
  /** Shows the label as a small title above the dropdown (a bar of several dropdowns that would otherwise read as unnamed boxes). */
  titled?: boolean;
}

/** A compact dropdown for the filter bar (the label is read by screen readers, the first option says "all"). */
export function FilterSelect<V extends string>({ label, value, onChange, options, titled = false }: FilterSelectProps<V>) {
  const select = (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => {
        const chosen = options.find((option) => option.value === event.target.value);
        if (chosen) onChange(chosen.value);
      }}
      className="min-h-[44px] min-w-0 max-w-full truncate rounded-xl border border-border-strong/80 bg-surface px-3 text-body text-text shadow-2xs transition-all duration-200 ease-standard hover:border-text-3 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus md:min-h-0 md:h-10"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
  return titled ? (
    <label className="flex flex-col gap-1">
      <span className="text-caption font-medium text-text-2">{label}</span>
      {select}
    </label>
  ) : (
    select
  );
}

/** One row above a table: search and filters at the start, extra actions (export, add) at the end; wraps on phones. */
export function FilterBar({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5">
      <div role="search" className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {children}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
