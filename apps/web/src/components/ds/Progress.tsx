import { cx } from "./variants";

type ProgressTone = "brand" | "success" | "warning" | "danger";

const FILL: Record<ProgressTone, string> = {
  brand: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger"
};

interface ProgressProps {
  /** 0 to 100. */
  value: number;
  /** Accessible name; also shown above the bar when `showLabel` is set. */
  label: string;
  showLabel?: boolean;
  tone?: ProgressTone;
  className?: string;
}

export function Progress({ value, label, showLabel = false, tone = "brand", className }: ProgressProps) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      {showLabel ? (
        <div className="flex items-center justify-between text-small text-text-2">
          <span>{label}</span>
          <span className="tabular-nums">{Math.round(clamped)}%</span>
        </div>
      ) : null}
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamped)} className="h-2 overflow-hidden rounded-full bg-surface-3">
        <div className={cx("h-full rounded-full transition-[width] duration-500 ease-standard", FILL[tone])} style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}
