import type { ComponentType, ReactNode } from "react";

/** A calm admin section: ds surface card with an optional icon, title row, actions and content. */
export function SectionCard({ title, icon: Icon, actions, children, className }: {
  title: string;
  icon?: ComponentType<{ size?: number }>;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`flex min-w-0 flex-col gap-3.5 rounded-md border border-border bg-surface p-5 ${className ?? ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2 font-display text-h3 text-text">
          {Icon ? (
            <span aria-hidden="true" className="flex text-text-3">
              <Icon size={18} />
            </span>
          ) : null}
          {title}
        </h2>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
