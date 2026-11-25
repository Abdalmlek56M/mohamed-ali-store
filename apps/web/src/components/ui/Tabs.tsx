"use client";

import { useId, type ComponentType, type KeyboardEvent, type ReactNode } from "react";
import { useTabIndicator } from "./use-tab-indicator";

export interface TabItem<T extends string> {
  value: T;
  label: string;
  icon?: ComponentType<{ size?: number }>;
  count?: number;
}

export interface TabsProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
  children?: ReactNode;
}

/**
 * Accessible horizontal tab bar with the signature 45° diagonal active-tab marker (`brief.md §2, §4, §6`).
 * Supports Left/Right/Home/End keyboard navigation in both RTL and LTR.
 */
export function Tabs<T extends string>({ items, value, onChange, ariaLabel, className = "", children }: TabsProps<T>) {
  const baseId = useId();
  const rowRef = useTabIndicator<HTMLDivElement>(value);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = items.findIndex((item) => item.value === value);
    if (index < 0) return;
    const rtl = event.currentTarget.closest("[dir]")?.getAttribute("dir") === "rtl";
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";

    let nextIndex = -1;
    if (event.key === forward) nextIndex = (index + 1) % items.length;
    else if (event.key === backward) nextIndex = (index - 1 + items.length) % items.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = items.length - 1;

    const candidate = nextIndex >= 0 ? items[nextIndex] : undefined;
    if (candidate) {
      event.preventDefault();
      onChange(candidate.value);
      document.getElementById(`${baseId}-tab-${candidate.value}`)?.focus();
    }
  }

  return (
    <div className={`flex min-w-0 flex-col gap-4 ${className}`}>
      <div
        ref={rowRef}
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        className="tabs-slide relative flex items-center gap-1 overflow-x-auto border-b border-line pb-px [--ind-bg:transparent] [--ind-fg:var(--text)] [scrollbar-width:none]"
      >
        <span
          aria-hidden="true"
          className="tab-indicator !top-auto !bottom-0 !h-[3px] !rounded-none !bg-blue tab-marker-diagonal"
        />
        {items.map((item) => {
          const active = item.value === value;
          const Icon = item.icon;
          return (
            <button
              key={item.value}
              id={`${baseId}-tab-${item.value}`}
              type="button"
              role="tab"
              tabIndex={active ? 0 : -1}
              aria-selected={active}
              data-active={active}
              onClick={() => onChange(item.value)}
              className={`relative flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 text-[13px] font-bold transition-colors sm:gap-2 sm:px-3.5 sm:text-sm ${active ? "text-fg" : "text-muted hover:text-fg"}`}
            >
              {Icon ? (
                <span aria-hidden="true" className={active ? "text-blue-text" : "text-muted"}>
                  <Icon size={17} />
                </span>
              ) : null}
              <span>{item.label}</span>
              {item.count !== undefined ? (
                <span className={`price-num rounded-sm px-1.5 py-0.5 text-[11px] font-extrabold ${active ? "bg-blue-soft text-blue-text" : "bg-panel-raised text-muted"}`}>
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {children ? <div className="tab-rise min-w-0">{children}</div> : null}
    </div>
  );
}
