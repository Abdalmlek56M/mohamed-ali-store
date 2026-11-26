import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx, ICON_STROKE } from "./variants";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** One action: a Button or link. */
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cx("flex flex-col items-center gap-3 px-4 py-12 text-center", className)}>
      <span className="inline-flex size-14 items-center justify-center rounded-full bg-surface-3 text-text-2">
        <Icon className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
      </span>
      <h3 className="font-display text-h3 text-text">{title}</h3>
      {description ? <p className="max-w-prose text-body text-text-2">{description}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
