"use client";

import { useId, type KeyboardEvent } from "react";
import { cx } from "./variants";

export interface TabItem {
  value: string;
  label: string;
  count?: number;
  disabled?: boolean;
}

interface TabsProps {
  items: TabItem[];
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  /** Prefix for tab and panel ids: tab `${idPrefix}-tab-${value}`, panel `${idPrefix}-panel-${value}`. */
  idPrefix?: string;
  className?: string;
}

/** Wrapping tabs with an optional count. Arrow keys, Home and End move between tabs. */
export function Tabs({ items, value, onValueChange, label, idPrefix, className }: TabsProps) {
  const generated = useId();
  const prefix = idPrefix ?? generated;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const enabled = items.filter((item) => !item.disabled);
    const index = enabled.findIndex((item) => item.value === value);
    if (index < 0) return;
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";
    let next: TabItem | undefined;
    if (event.key === forward) next = enabled[(index + 1) % enabled.length];
    else if (event.key === backward) next = enabled[(index - 1 + enabled.length) % enabled.length];
    else if (event.key === "Home") next = enabled[0];
    else if (event.key === "End") next = enabled[enabled.length - 1];
    if (!next) return;
    event.preventDefault();
    onValueChange(next.value);
    document.getElementById(`${prefix}-tab-${next.value}`)?.focus();
  }

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className={cx("flex max-w-full flex-wrap gap-1 rounded-2xl border border-border bg-surface-2/70 p-1", className)}>
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            id={`${prefix}-tab-${item.value}`}
            aria-controls={`${prefix}-panel-${item.value}`}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={item.disabled}
            onClick={() => onValueChange(item.value)}
            className={cx(
              "inline-flex min-h-11 min-w-0 flex-auto items-center justify-center gap-2 rounded-xl px-3 py-2 text-small font-semibold transition-colors duration-150 ease-standard [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none sm:flex-initial sm:px-4 sm:text-body",
              selected ? "bg-surface text-link shadow-xs ring-1 ring-border" : "text-text-2 hover:bg-surface hover:text-text",
              item.disabled && "cursor-not-allowed text-text-3 hover:text-text-3"
            )}
          >
            {item.label}
            {item.count !== undefined ? (
              <span className={cx("rounded-full px-1.5 text-caption tabular-nums", selected ? "bg-primary-soft text-link" : "bg-surface-3 text-text-2")}>
                {item.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
