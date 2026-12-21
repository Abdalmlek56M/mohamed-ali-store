"use client";

import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { ActionElement } from "./ActionElement";
import { usePopover } from "./use-popover";
import { cx, ICON_STROKE } from "./variants";

export interface MenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  href?: string;
  onSelect?: () => void;
  tone?: "default" | "danger";
  disabled?: boolean;
  /** Draws a divider above this item. */
  separatorBefore?: boolean;
  /** Optional section heading rendered above this item (for grouped menus). */
  groupLabel?: string;
}

export interface MenuTriggerProps {
  onClick: () => void;
  "aria-expanded": boolean;
  "aria-haspopup": "menu";
  "aria-controls": string;
}

interface DropdownMenuProps {
  trigger: (props: MenuTriggerProps) => ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
}

const ITEMS = "[role=menuitem]:not([disabled]):not([aria-disabled=true])";

/** Account menu, sort menu. Arrow keys, Home, End move; Esc closes. */
export function DropdownMenu({ trigger, items, align = "start" }: DropdownMenuProps) {
  const { open, setOpen, rootRef, panelId } = usePopover();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) panelRef.current?.querySelector<HTMLElement>(ITEMS)?.focus();
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const entries = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(ITEMS));
    const index = entries.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement | undefined;
    if (event.key === "ArrowDown") next = entries[(index + 1) % entries.length];
    else if (event.key === "ArrowUp") next = entries[(index - 1 + entries.length) % entries.length];
    else if (event.key === "Home") next = entries[0];
    else if (event.key === "End") next = entries[entries.length - 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
  }

  return (
    <div ref={rootRef} className="relative inline-flex">
      {trigger({ onClick: () => setOpen(!open), "aria-expanded": open, "aria-haspopup": "menu", "aria-controls": panelId })}
      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="menu"
          onKeyDown={onKeyDown}
          className={cx(
            "absolute top-full z-50 mt-2 min-w-56 rounded-2xl border border-border bg-surface p-1.5 shadow-lg motion-safe:animate-fade-in",
            align === "start" ? "start-0" : "end-0"
          )}
        >
          {items.map(({ id, label, icon: Icon, href, onSelect, tone = "default", disabled, separatorBefore, groupLabel }) => (
            <div key={id}>
              {separatorBefore ? <div role="separator" className="my-1 h-px bg-border" /> : null}
              {groupLabel ? (
                <div role="presentation" className="px-2 pt-1.5 pb-1 text-[11px] font-bold tracking-wide text-text-3">
                  {groupLabel}
                </div>
              ) : null}
              <ActionElement
                role="menuitem"
                href={href}
                disabled={disabled}
                onClick={() => {
                  onSelect?.();
                  setOpen(false);
                }}
                className={cx(
                  "flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-start text-body transition-colors duration-150 ease-standard motion-reduce:transition-none [overflow-wrap:anywhere]",
                  disabled
                    ? "cursor-not-allowed text-text-3"
                    : tone === "danger"
                      ? "text-danger hover:bg-danger-soft"
                      : "text-text hover:bg-surface-3"
                )}
              >
                {Icon ? <Icon className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
                {label}
              </ActionElement>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
