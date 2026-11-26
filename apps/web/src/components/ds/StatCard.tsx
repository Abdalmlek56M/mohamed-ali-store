import { ArrowDown, ArrowUp, Minus, type LucideIcon } from "lucide-react";
import { Skeleton } from "./Skeleton";
import { cx, ICON_STROKE } from "./variants";

type Trend = "up" | "down" | "flat";

const TREND: Record<Trend, { Icon: LucideIcon; tone: string }> = {
  up: { Icon: ArrowUp, tone: "text-success" },
  down: { Icon: ArrowDown, tone: "text-danger" },
  flat: { Icon: Minus, tone: "text-text-3" }
};

interface StatCardProps {
  label: string;
  /** Already formatted ("48,250 EGP", "126"). */
  value: string;
  icon?: LucideIcon;
  /** Change against the previous period. */
  delta?: { text: string; trend: Trend };
  hint?: string;
  loading?: boolean;
  className?: string;
}

export function StatCard({ label, value, icon: Icon, delta, hint, loading = false, className }: StatCardProps) {
  const trend = delta ? TREND[delta.trend] : null;
  return (
    <div className={cx("flex flex-col gap-3 rounded-md border border-border bg-surface p-4", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-small font-medium text-text-2">{label}</p>
        {Icon ? (
          <span className="inline-flex size-9 items-center justify-center rounded-sm bg-primary-soft text-link">
            <Icon className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        ) : null}
      </div>
      {loading ? (
        <>
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </>
      ) : (
        <>
          <p dir="auto" className="font-price text-h2 tabular-nums text-text">
            {value}
          </p>
          {trend && delta ? (
            <p className={cx("inline-flex items-center gap-1 text-caption font-semibold", trend.tone)}>
              <trend.Icon className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span className="font-price tabular-nums">{delta.text}</span>
              {hint ? <span className="font-normal text-text-3">{hint}</span> : null}
            </p>
          ) : hint ? (
            <p className="text-caption text-text-3">{hint}</p>
          ) : null}
        </>
      )}
    </div>
  );
}
