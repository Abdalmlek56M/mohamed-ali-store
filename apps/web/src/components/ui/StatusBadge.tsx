import type { ComponentType, ReactNode } from "react";
import type { StatusTone } from "./status-badge-rules";

const SQUARE_TONES: Record<StatusTone, string> = {
  neutral: "bg-muted",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-blue"
};

interface StatusBadgeProps {
  tone: StatusTone;
  /** Kept optional for unmigrated Phase 1–4 callers; `brief.md §4.1` renders a coloured square + plain text without icons. */
  icon?: ComponentType<{ size?: number }>;
  children: ReactNode;
}

/**
 * Order, warranty, request, and payment state indicator (`brief.md §4.1`):
 * A small sharp coloured square (`8×8px`) + plain bold text — never a rounded pill.
 */
export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs font-bold leading-none text-fg">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-[2px] ${SQUARE_TONES[tone]}`} />
      <span>{children}</span>
    </span>
  );
}
