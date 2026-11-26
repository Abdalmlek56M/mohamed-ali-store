import type { ReactNode } from "react";
import { cx } from "./variants";

interface TooltipProps {
  label: string;
  children: ReactNode;
  side?: "top" | "bottom";
  className?: string;
}

/** CSS-only tooltip: shows on hover (pointer devices) and on keyboard focus inside. */
export function Tooltip({ label, children, side = "top", className }: TooltipProps) {
  return (
    <span className={cx("group/tip relative inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className={cx(
          "pointer-events-none absolute start-1/2 z-50 w-max max-w-60 -translate-x-1/2 rounded-xs bg-secondary px-2 py-1 text-caption text-on-secondary opacity-0 shadow-md transition-opacity duration-120 ease-standard rtl:translate-x-1/2 motion-reduce:transition-none",
          "group-focus-within/tip:opacity-100 group-hover/tip:opacity-100",
          side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5"
        )}
      >
        {label}
      </span>
    </span>
  );
}
