import type { ReactNode } from "react";

/** A dashboard card with a title, an optional action at the end and an optional footnote. */
export function Panel({ title, action, note, children }: { title: ReactNode; action?: ReactNode; note?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-2xl bg-surface p-5 shadow-xs ring-1 ring-border/60 transition-shadow duration-200 ease-standard">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="font-display text-h3 font-semibold text-text">{title}</h2>
        {action}
      </div>
      {children}
      {note ? <p className="mt-auto text-caption text-text-3">{note}</p> : null}
    </section>
  );
}

/** A small table inside a panel; scrolls sideways on phones. */
export function PanelTable({ headers, children }: { headers: readonly string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="data-table w-full border-collapse text-small">
        <thead className="border-b border-border bg-surface-2 text-caption text-text-2">
          <tr>
            {headers.map((header, index) => (
              <th key={index} scope="col" className="whitespace-nowrap px-2.5 py-2 text-start font-semibold">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

export function Empty({ message }: { message: string }) {
  return <p className="py-4 text-center text-body text-text-3">{message}</p>;
}
