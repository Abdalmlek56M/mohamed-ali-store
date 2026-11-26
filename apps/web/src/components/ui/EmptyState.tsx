import type { ComponentType, ReactNode } from "react";

export interface EmptyStateProps {
  /** Kept optional for unmigrated Phase 1–4 callers; `brief.md §4.1` forbids empty-state illustrations/icons. */
  icon?: ComponentType<{ size?: number }>;
  title: string;
  help?: string;
  action?: ReactNode;
  className?: string;
}

/**
 * Counter empty state (`brief.md §4.1`):
 * One concise line + one action — NO illustration or icon circle.
 */
export function EmptyState({ title, help, action, className = "" }: EmptyStateProps) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-panel px-4 py-3.5 text-sm ${className}`}
    >
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <b className="font-extrabold text-fg">{title}</b>
        {help ? <span className="text-muted">{help}</span> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
