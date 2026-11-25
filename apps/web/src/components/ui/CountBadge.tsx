/** Numeric count badge on cart and notification controls (Montserrat tabular figures, brand blue fill). */
export function CountBadge({ children, className = "" }: { children: string | number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`badge-pop price-num absolute -top-0.5 end-0 flex h-5 min-w-5 items-center justify-center rounded-sm bg-blue px-1.5 text-[11px] font-extrabold leading-none text-on-blue ring-2 ring-panel ${className}`}
    >
      {children}
    </span>
  );
}
