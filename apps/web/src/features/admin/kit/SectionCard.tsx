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
    <section className={`flex min-w-0 flex-col gap-4 rounded-2xl bg-surface p-5 shadow-xs ring-1 ring-border/60 transition-shadow duration-200 ease-standard sm:p-6 ${className ?? ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/70 pb-3">
        <h2 className="flex min-w-0 items-center gap-2.5 font-display text-h3 font-bold text-text [overflow-wrap:anywhere]">
          {Icon ? (
            <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary-soft/70 text-link">
              <Icon size={17} />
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
