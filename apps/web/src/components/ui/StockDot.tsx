/**
 * Stock state indicator: solid green dot when available, red dot when sold out.
 * Outlined flat surface (no backdrop-blur, no infinite ping animation — `brief.md §3 & §4`).
 */
export function StockDot({ available, label }: { available: boolean; label: string }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-sm border border-line bg-panel px-2.5 text-xs font-bold text-fg">
      <span aria-hidden="true" className={`inline-flex size-2 rounded-full ${available ? "bg-success" : "bg-danger"}`} />
      {label}
    </span>
  );
}
