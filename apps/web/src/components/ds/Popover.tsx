"use client";

import type { ReactNode } from "react";
import { usePopover } from "./use-popover";
import { cx } from "./variants";

export interface PopoverTriggerProps {
  onClick: () => void;
  "aria-expanded": boolean;
  "aria-haspopup": "dialog";
  "aria-controls": string;
}

interface PopoverProps {
  /** Render the trigger (a Button, IconButton) with the props it needs. */
  trigger: (props: PopoverTriggerProps) => ReactNode;
  children: ReactNode;
  align?: "start" | "end";
  className?: string;
}

/** A small floating panel under its trigger (filters, quick info). */
export function Popover({ trigger, children, align = "start", className }: PopoverProps) {
  const { open, setOpen, rootRef, panelId } = usePopover();
  return (
    <div ref={rootRef} className="relative inline-flex">
      {trigger({ onClick: () => setOpen(!open), "aria-expanded": open, "aria-haspopup": "dialog", "aria-controls": panelId })}
      {open ? (
        <div
          id={panelId}
          role="dialog"
          className={cx(
            "absolute top-full z-50 mt-1 w-72 rounded-md border border-border bg-surface p-4 text-body text-text shadow-md animate-pop",
            align === "start" ? "start-0" : "end-0",
            className
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
