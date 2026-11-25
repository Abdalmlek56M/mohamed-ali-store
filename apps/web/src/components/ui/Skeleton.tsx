import { cardClass } from "./Card";

/** Muted surface placeholder block while content loads (skeletons, never spinners; stops under reduced motion). */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-sm bg-panel-raised motion-reduce:animate-none ${className}`} />;
}

/** Card-shaped skeleton placeholder. */
export function SkeletonCard({ lines = 3, className = "" }: { lines?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cardClass({ padding: "md", className })}>
      <Skeleton className="h-4 w-2/5" />
      <div className="mt-3 flex flex-col gap-2">
        {Array.from({ length: lines }, (_, index) => (
          <Skeleton key={index} className={`h-3 ${index === lines - 1 ? "w-3/5" : "w-full"}`} />
        ))}
      </div>
    </div>
  );
}

/** Grid of product/build card skeletons. */
export function SkeletonCards({ count = 6, label }: { count?: number; label: string }) {
  return (
    <div role="status" aria-label={label}>
      <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-[repeat(auto-fill,minmax(230px,1fr))] md:gap-4">
        {Array.from({ length: count }, (_, index) => (
          <li key={index} className={`${cardClass({ padding: "none" })} overflow-hidden`}>
            <Skeleton className="aspect-square w-full rounded-none" />
            <div className="flex flex-col gap-2 p-4">
              <Skeleton className="h-3.5 w-4/5" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="mt-2 h-10 w-full rounded-sm" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Stacked row skeletons for account or admin lists. */
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, index) => (
        <SkeletonCard key={index} lines={2} />
      ))}
    </div>
  );
}
