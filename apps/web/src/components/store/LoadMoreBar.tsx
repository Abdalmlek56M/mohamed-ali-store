import { Button } from "@/components/ui/Button";

export interface LoadMoreBarProps {
  shown: number;
  total: number;
  label: string;
  loading?: boolean;
  onLoadMore: () => void;
  className?: string;
}

/**
 * Counter catalog paging bar (`brief.md §4.1`):
 * `"اعرض المزيد (24 من 310)"` — single clear rectangular action with progress track, replacing numbered pagers.
 */
export function LoadMoreBar({ shown, total, label, loading = false, onLoadMore, className = "" }: LoadMoreBarProps) {
  if (shown >= total) return null;
  const pct = total > 0 ? Math.min(100, Math.round((shown / total) * 100)) : 0;

  return (
    <div className={`flex flex-col items-center gap-2.5 pt-4 ${className}`}>
      <div aria-hidden="true" className="h-1 w-48 overflow-hidden rounded-[2px] bg-line">
        <div className="h-full bg-blue transition-[width] duration-150" style={{ width: `${pct}%` }} />
      </div>
      <Button variant="secondary" loading={loading} onClick={onLoadMore}>
        {label}
      </Button>
    </div>
  );
}
