import type { SpecRow } from "./spec-rows";

/** The few facts a buyer compares first, as large readings in a strip under the title: the value in the price face, its name small above. */
export function KeySpecs({ rows }: { rows: SpecRow[] }) {
  if (rows.length === 0) return null;
  return (
    <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-px overflow-hidden rounded-md border border-border bg-border">
      {rows.map((row) => (
        <div key={row.key} className="flex min-w-0 flex-col gap-1 bg-surface-2 px-3 py-2.5">
          <dt className="text-overline uppercase text-text-3 [overflow-wrap:anywhere]">{row.name}</dt>
          <dd dir="auto" className="m-0 font-price text-h4 tabular-nums text-text [overflow-wrap:anywhere] [unicode-bidi:isolate]">
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
