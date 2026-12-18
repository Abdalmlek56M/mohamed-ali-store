import type { ReactNode } from "react";

/** One stacked section of the system page: a title, a one-line hint and its content. */
export function SectionCard({ title, hint, children, danger = false }: { title: string; hint?: string; children: ReactNode; danger?: boolean }) {
  return (
    <section className={`flex min-w-0 flex-col gap-3 rounded-2xl border bg-surface p-5 ${danger ? "border-danger/40" : "border-border"}`}>
      <div className="flex flex-col gap-1">
        <h2 className={`m-0 text-lg font-bold ${danger ? "text-error-text" : ""}`}>{title}</h2>
        {hint ? <p className="m-0 text-sm text-text-3">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}
