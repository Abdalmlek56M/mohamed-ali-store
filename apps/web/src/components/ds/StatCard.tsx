import { ArrowDown, ArrowUp, Minus, type LucideIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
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
  compactMobile?: boolean;
  /** Already formatted ("48,250 EGP", "126"). */
  value: string;
  icon?: LucideIcon;
  /** Change against the previous period. */
  delta?: { text: string; trend: Trend };
  hint?: string;
  loading?: boolean;
  /** Makes the whole card a link to the screen behind the number. */
  href?: string;
  className?: string;
}

export function StatCard({ compactMobile = false, label, value, icon: Icon, delta, hint, loading = false, href, className }: StatCardProps) {
  const trend = delta ? TREND[delta.trend] : null;
  const box = cx(
    "flex flex-col gap-3 rounded-md border border-border bg-surface p-4",
    compactMobile && "min-w-0 max-sm:gap-1 max-sm:rounded-2xl max-sm:p-3",
    href && "transition-colors duration-120 ease-standard hover:border-primary hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
    className
  );
  const content = (
    <>
      <div className={cx("flex items-center justify-between gap-3", compactMobile && "max-sm:gap-1")}>
        <p className={cx("text-small font-medium text-text-2", compactMobile && "max-sm:text-caption")}>{label}</p>
        {Icon ? (
          <span className={cx("inline-flex size-9 items-center justify-center rounded-sm bg-primary-soft text-link", compactMobile && "max-sm:hidden")}>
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
          <p dir="auto" className={cx("font-price text-h2 tabular-nums text-text", compactMobile && "max-sm:text-body max-sm:font-bold max-sm:[overflow-wrap:anywhere]")}>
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
    </>
  );
  return href ? <Link href={href} className={box}>{content}</Link> : <div className={box}>{content}</div>;
}
