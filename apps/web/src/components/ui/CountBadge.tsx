/** Rectangular numeric counter on notification controls (`brief.md §4.1`: no pills anywhere, Montserrat tabular figures). */
export function CountBadge({ children, className = "" }: { children: string | number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`price-num absolute -top-1 end-0 flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] bg-blue px-1 text-[11px] font-extrabold leading-none text-on-blue ring-2 ring-panel ${className}`}
    >
      {children}
    </span>
  );
}
