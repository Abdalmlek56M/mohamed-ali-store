/**
 * Counter loading skeletons (`brief.md §4 & §4.1`):
 * Shaped like the real rows (`PriceTagRow`) and flat tiles (`FlatItemTile`), never old boxed vertical cards.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none ${className}`} />;
}

/** Single row-shaped skeleton block. */
export function SkeletonCard({ lines = 2, className = "" }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={`flex items-center gap-3 border-b border-line py-3 ${className}`}>
      <Skeleton className="size-12 shrink-0 rounded-sm" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {Array.from({ length: lines }, (_, index) => (
          <Skeleton key={index} className={`h-3.5 ${index === lines - 1 ? "w-2/5" : "w-4/5"}`} />
        ))}
      </div>
      <Skeleton className="h-9 w-24 shrink-0 rounded-sm" />
    </div>
  );
}

/** Responsive skeleton list: price-tag rows on phone (`< lg`), flat boxless tiles on desktop (`>= lg`). */
export function SkeletonCards({ count = 6, label }: { count?: number; label: string }) {
  return (
    <div role="status" aria-label={label}>
      <div className="flex flex-col lg:hidden">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="flex items-center gap-3 border-b border-line py-3">
            <Skeleton className="size-[88px] shrink-0 rounded-sm" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-5 w-28" />
            </div>
            <Skeleton className="h-9 w-20 shrink-0 rounded-sm" />
          </div>
        ))}
      </div>
      <div className="hidden grid-cols-4 gap-5 lg:grid">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} className="flex flex-col gap-2.5">
            <Skeleton className="aspect-square w-full rounded-sm" />
            <Skeleton className="h-4 w-4/5" />
            <div className="flex items-center justify-between border-t border-line pt-2">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="size-9 rounded-sm" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Stacked row skeletons for account receipts or lists. */
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-hidden="true" className="flex flex-col">
      {Array.from({ length: rows }, (_, index) => (
        <SkeletonCard key={index} lines={2} />
      ))}
    </div>
  );
}
