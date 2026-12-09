import type { SpecRow } from "./spec-rows";

/** The item's specifications as a clean two-column table: the name on the start, the value beside it. */
export function SpecTable({ rows }: { rows: SpecRow[] }) {
  return (
    <div className="max-w-3xl overflow-hidden rounded-md border border-border">
      <table className="w-full border-collapse text-small">
        <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="border-b border-border last:border-b-0 odd:bg-surface-2">
            <th scope="row" className="w-2/5 px-4 py-2.5 text-start align-top text-overline font-medium uppercase text-text-3">
              {row.name}
            </th>
            <td dir="auto" className="px-4 py-2.5 text-start align-top font-price tabular-nums font-medium text-text [overflow-wrap:anywhere] [unicode-bidi:isolate]">
              {row.value}
            </td>
          </tr>
        ))}
        </tbody>
      </table>
    </div>
  );
}
