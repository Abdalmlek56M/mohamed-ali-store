"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import { IconButton } from "./Button";
import { ChoiceRow } from "./ChoiceRow";
import { fieldClass } from "./field-class";
import { ChevronDownIcon, CloseIcon, SearchIcon } from "./icons";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string> {
  label: string;
  labelEnd?: ReactNode;
  name: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  hint?: string;
  error?: string | null;
  disabled?: boolean;
  labelClassName?: string;
}

const LONG_LIST_THRESHOLD = 6;

/**
 * Counter Select (`brief.md §4.1`):
 * - Trigger matches filled `Field` (no side/top border at rest, 2 px bottom line, 2 px blue outline on focus).
 * - Choices render as full-width `ChoiceRow`s (square marker + diagonal tick).
 * - Long lists (`>= 6` options) open a full-screen picker on phone (`< md`) with instant search.
 */
export function Select<T extends string>({
  label,
  labelEnd,
  name,
  value,
  onChange,
  options,
  hint,
  error,
  disabled = false,
  labelClassName
}: SelectProps<T>) {
  const tc = useTranslations("common");
  const listId = useId();
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  const [open, setOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setMobileSheet(false);
    setQuery("");
  }, []);

  useDismiss(containerRef, open && !mobileSheet, close);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (mobileSheet && !dialog.open) dialog.showModal();
    if (!mobileSheet && dialog.open) dialog.close();
    document.body.style.overflow = mobileSheet ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileSheet]);

  const selected = options.find((opt) => opt.value === value) ?? options[0];
  const isLong = options.length >= LONG_LIST_THRESHOLD;

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(trimmed));
  }, [options, query]);

  function toggle() {
    if (disabled) return;
    if (open || mobileSheet) {
      close();
      return;
    }
    const onMobileViewport = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
    if (isLong && onMobileViewport) {
      setMobileSheet(true);
    } else {
      setOpen(true);
    }
  }

  function pick(next: T) {
    onChange(next);
    close();
  }

  return (
    <div ref={containerRef} className="relative flex min-w-0 flex-col gap-1.5">
      <input type="hidden" name={name} value={value} />
      <span className={`flex min-w-0 flex-wrap items-center justify-between gap-1.5 text-xs font-semibold text-muted${labelClassName ? ` ${labelClassName}` : ""}`}>
        <span id={`${listId}-label`}>{label}</span>
        {labelEnd}
      </span>

      <button
        type="button"
        disabled={disabled}
        aria-labelledby={`${listId}-label`}
        aria-haspopup="listbox"
        aria-expanded={open || mobileSheet}
        aria-controls={open ? listId : undefined}
        data-invalid={error ? "true" : undefined}
        aria-describedby={describedBy}
        onClick={toggle}
        className={`${fieldClass} flex items-center justify-between gap-2 text-start`}
      >
        <span className="min-w-0 flex-1 truncate">{selected?.label ?? ""}</span>
        <span aria-hidden="true" className={`shrink-0 text-muted transition-transform duration-150 ${open ? "rotate-180 text-blue-text" : ""}`}>
          <ChevronDownIcon size={16} />
        </span>
      </button>

      {open ? (
        <div
          id={listId}
          role="listbox"
          aria-labelledby={`${listId}-label`}
          className="fade-instant absolute inset-x-0 top-[calc(100%+4px)] z-40 flex max-h-72 flex-col gap-1 overflow-y-auto rounded-md border-2 border-line-strong bg-panel p-1.5"
        >
          {options.map((option) => (
            <ChoiceRow
              key={option.value}
              role="option"
              label={option.label}
              selected={option.value === value}
              disabled={option.disabled}
              onSelect={() => pick(option.value)}
            />
          ))}
        </div>
      ) : null}

      <dialog
        ref={dialogRef}
        aria-label={label}
        onClose={close}
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-canvas p-0 text-fg md:hidden"
      >
        {mobileSheet ? (
          <div className="flex h-full flex-col">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b-2 border-line bg-panel px-4 py-3">
              <b className="type-section-title">{label}</b>
              <IconButton icon={CloseIcon} label={tc("close")} variant="secondary" size="sm" onClick={close} />
            </div>
            {options.length >= LONG_LIST_THRESHOLD ? (
              <div className="shrink-0 border-b border-line bg-panel px-4 py-2.5">
                <div className="relative flex items-center">
                  <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3.5 flex items-center text-muted">
                    <SearchIcon size={17} />
                  </span>
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label={label}
                    className={`${fieldClass} ps-10`}
                  />
                </div>
              </div>
            ) : null}
            <div role="listbox" aria-label={label} className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              {filtered.map((option) => (
                <ChoiceRow
                  key={option.value}
                  role="option"
                  label={option.label}
                  selected={option.value === value}
                  disabled={option.disabled}
                  onSelect={() => pick(option.value)}
                />
              ))}
            </div>
          </div>
        ) : null}
      </dialog>

      {hint && !error ? (
        <span id={hintId} className="text-xs font-normal text-muted">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} role="alert" className="text-xs font-bold text-danger-text">
          {error}
        </span>
      ) : null}
    </div>
  );
}
