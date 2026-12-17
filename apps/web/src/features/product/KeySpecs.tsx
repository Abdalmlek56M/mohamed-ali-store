import type { SpecRow } from "./spec-rows";

/** The few facts a buyer compares first, rendered as clean individual spec cards (never leaving empty gray dead cells). */
export function KeySpecs({ rows }: { rows: SpecRow[] }) {
  if (rows.length === 0) return null;
  return (
    <dl className="m-0 grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))]">
      {rows.map((row) => (
        <div
          key={row.key}
          className="flex min-w-0 flex-col gap-1 rounded-sm border border-border bg-surface-2 px-3.5 py-2.5 transition-colors duration-150 hover:border-border-strong"
        >
          <dt className="text-overline text-text-3 ltr:uppercase rtl:tracking-normal [overflow-wrap:anywhere]">{row.name}</dt>
          <dd dir="auto" className="m-0 font-price text-h4 font-bold tabular-nums text-text [overflow-wrap:anywhere] [unicode-bidi:isolate]">
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
