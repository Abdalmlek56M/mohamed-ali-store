"use client";

import { Check, ChevronDown, Search, X } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { IconButton } from "@/components/ds/IconButton";
import { ICON_STROKE } from "@/components/ds/variants";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import { fieldClass } from "./TextField";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface SelectFieldProps<T extends string> {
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

function OptionRow({
  label,
  selected,
  disabled,
  onSelect
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      disabled={disabled}
      onClick={onSelect}
      className={`flex min-h-10 w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-start text-body font-medium transition-colors duration-120 ease-standard focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:text-text-3 ${
        selected ? "bg-primary-soft text-link font-semibold" : "text-text hover:bg-surface-2"
      }`}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {selected ? <Check className="size-4 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
    </button>
  );
}

/**
 * Controlled searchable admin select built on design-system semantic tokens.
 * Long lists (`>= 6` options) open a full-screen searchable sheet on phone (`< md`).
 */
export function SelectField<T extends string>({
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
}: SelectFieldProps<T>) {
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
      <span className={`flex min-w-0 flex-wrap items-center justify-between gap-1.5 text-caption font-semibold text-text-2${labelClassName ? ` ${labelClassName}` : ""}`}>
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
        className={`${fieldClass} flex items-center justify-between gap-2 text-start${error ? " border-danger" : ""}`}
      >
        <span className="min-w-0 flex-1 truncate">{selected?.label ?? ""}</span>
        <ChevronDown
          className={`size-4 shrink-0 text-text-3 transition-transform duration-150 ease-standard ${open ? "rotate-180 text-link" : ""}`}
          strokeWidth={ICON_STROKE}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          id={listId}
          role="listbox"
          aria-labelledby={`${listId}-label`}
          className="animate-pop absolute inset-x-0 top-[calc(100%+4px)] z-50 flex max-h-72 flex-col gap-0.5 overflow-y-auto rounded-xl border border-border-strong bg-surface p-1.5 shadow-md"
        >
          {options.map((option) => (
            <OptionRow
              key={option.value}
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
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-bg p-0 text-text md:hidden"
      >
        {mobileSheet ? (
          <div className="flex h-full flex-col">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3">
              <b className="font-display text-h4 font-semibold text-text">{label}</b>
              <IconButton icon={X} label={tc("close")} variant="outline" size="sm" onClick={close} />
            </div>
            {options.length >= LONG_LIST_THRESHOLD ? (
              <div className="shrink-0 border-b border-border bg-surface px-4 py-2.5">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute start-3.5 size-4 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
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
            <div role="listbox" aria-label={label} className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              {filtered.map((option) => (
                <OptionRow
                  key={option.value}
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
        <span id={hintId} className="text-caption font-normal text-text-3">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} role="alert" className="text-caption font-semibold text-danger">
          {error}
        </span>
      ) : null}
    </div>
  );
}
