import type { ReactNode } from "react";
import { cx } from "./variants";

interface TooltipProps {
  label: string;
  children: ReactNode;
  side?: "top" | "bottom";
  align?: "center" | "end" | "start";
  className?: string;
}

/**
 * CSS-only tooltip: shows on hover (pointer devices) and on keyboard focus inside (`:focus-visible`, so a dialog focusing its close button after a click shows nothing). Hidden with display:none (not opacity)
 * so a tooltip of an icon button at the screen edge never widens the page on phones.
 */
export function Tooltip({ label, children, side = "top", align = "center", className }: TooltipProps) {
  return (
    <span className={cx("group/tip relative inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className={cx(
          "pointer-events-none absolute z-50 w-max max-w-60 rounded-xs bg-secondary px-2 py-1 text-caption text-on-secondary shadow-md hidden animate-fade-in motion-reduce:animate-none",
          align === "end" ? "end-0" : align === "start" ? "start-0" : "start-1/2 -translate-x-1/2 rtl:translate-x-1/2",
          "group-has-[:focus-visible]/tip:block group-hover/tip:block",
          side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5"
        )}
      >
        {label}
      </span>
    </span>
  );
}
