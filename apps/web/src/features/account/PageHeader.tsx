import type { ReactNode } from "react";

/** The title of an account page and, on its end side, the page's one main action. */
export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-h3 text-text">{title}</h2>
      {action}
    </div>
  );
}
