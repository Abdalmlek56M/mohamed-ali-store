import type { SpecRow } from "./spec-rows";

/** Structured specification table inside a clean elevated surface with alternating soft zebra rows. */
export function SpecTable({ rows }: { rows: SpecRow[] }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border/70 bg-surface shadow-2xs">
      <table className="w-full border-collapse text-small">
        <tbody className="divide-y divide-border/60">
          {rows.map((row) => (
            <tr key={row.key} className="transition-colors duration-150 odd:bg-surface-2/55 hover:bg-primary-soft/30">
              <th scope="row" className="w-2/5 px-5 py-3.5 text-start align-top text-caption font-bold text-text-2 ltr:uppercase ltr:tracking-wide rtl:tracking-normal">
                {row.name}
              </th>
              <td dir="auto" className="px-5 py-3.5 text-start align-top font-price font-semibold tabular-nums text-text [overflow-wrap:anywhere] [unicode-bidi:isolate]">
                {row.value}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
