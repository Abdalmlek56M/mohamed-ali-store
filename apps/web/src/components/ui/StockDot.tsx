/** Availability square indicator (`brief.md §4.1`: sharp coloured square + plain text, no pills). */
export function StockDot({ available, label }: { available: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs font-bold text-fg">
      <span aria-hidden="true" className={`inline-flex size-2 shrink-0 rounded-[2px] ${available ? "bg-success" : "bg-danger"}`} />
      <span>{label}</span>
    </span>
  );
}
