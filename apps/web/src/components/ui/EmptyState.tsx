import type { ComponentType, ReactNode } from "react";
import { Card } from "./Card";
import { EmptyIcon } from "./EmptyIcon";

export interface EmptyStateProps {
  icon: ComponentType<{ size?: number }>;
  title: string;
  help?: string;
  action?: ReactNode;
  className?: string;
}

/** Empty state for any list or page: outlined icon, clear factual title, one short line, and at most one action. */
export function EmptyState({ icon, title, help, action, className }: EmptyStateProps) {
  return (
    <Card className={`items-start gap-3 ${className ?? ""}`} padding="lg">
      <EmptyIcon icon={icon} />
      <div className="flex flex-col gap-1">
        <h2 className="m-0 type-section-title">{title}</h2>
        {help ? <p className="m-0 max-w-[52ch] text-sm leading-6 text-muted">{help}</p> : null}
      </div>
      {action}
    </Card>
  );
}
