import { useTranslations } from "next-intl";
import { cx } from "./variants";

export type StockStatus = "in" | "low" | "out" | "request";

const DOT: Record<StockStatus, string> = {
  in: "bg-success",
  low: "bg-warning",
  out: "bg-text-3",
  request: "bg-primary"
};

const TEXT: Record<StockStatus, string> = {
  in: "text-success",
  low: "text-warning",
  out: "text-text-3",
  request: "text-link"
};

interface StockLineProps {
  status: StockStatus;
  /** Units left; used by the `low` text ("Only 2 left"). */
  count?: number;
  className?: string;
}

export function StockLine({ status, count, className }: StockLineProps) {
  const t = useTranslations("ds");
  const text =
    status === "in" ? t("inStock") : status === "low" ? t("lowStock", { count: count ?? 0 }) : status === "out" ? t("soldOut") : t("onRequest");
  return (
    <span className={cx("inline-flex items-center gap-1.5 text-small font-medium", TEXT[status], className)}>
      <span aria-hidden="true" className={cx("size-2 rounded-full", DOT[status])} />
      {text}
    </span>
  );
}
