import { cx } from "./variants";

type SkeletonVariant = "text" | "card" | "row" | "block";

interface SkeletonProps {
  variant?: SkeletonVariant;
  /** Number of text lines (variant `text`). */
  lines?: number;
  className?: string;
}

const BAR = "skeleton animate-shimmer rounded-xs";

/** Loading placeholders: text lines, a product-card shape, a table row, or a free block sized by `className`. */
export function Skeleton({ variant = "block", lines = 3, className }: SkeletonProps) {
  if (variant === "text") {
    return (
      <div aria-hidden="true" className={cx("flex flex-col gap-2", className)}>
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} className={cx(BAR, "h-4", i === lines - 1 && lines > 1 ? "w-3/5" : "w-full")} />
        ))}
      </div>
    );
  }
  if (variant === "card") {
    return (
      <div aria-hidden="true" className={cx("flex flex-col gap-3 rounded-md border border-border bg-surface p-3", className)}>
        <div className={cx(BAR, "aspect-square w-full rounded-sm")} />
        <div className={cx(BAR, "h-3 w-1/3")} />
        <div className={cx(BAR, "h-4 w-full")} />
        <div className={cx(BAR, "h-4 w-2/3")} />
        <div className={cx(BAR, "h-6 w-1/2")} />
        <div className={cx(BAR, "h-10 w-full rounded-sm")} />
      </div>
    );
  }
  if (variant === "row") {
    return (
      <div aria-hidden="true" className={cx("flex items-center gap-4 py-3", className)}>
        <div className={cx(BAR, "size-10 shrink-0 rounded-sm")} />
        <div className="flex flex-1 flex-col gap-2">
          <div className={cx(BAR, "h-4 w-1/2")} />
          <div className={cx(BAR, "h-3 w-1/3")} />
        </div>
        <div className={cx(BAR, "h-4 w-16")} />
      </div>
    );
  }
  return <div aria-hidden="true" className={cx(BAR, className)} />;
}
