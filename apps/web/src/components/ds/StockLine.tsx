import { useTranslations } from "next-intl";
import { cx } from "./variants";

export type StockStatus = "in" | "low" | "out" | "request";

const DOT: Record<StockStatus, string> = {
  in: "bg-success",
  low: "bg-success",
  out: "bg-danger",
  request: "bg-primary"
};

const TEXT: Record<StockStatus, string> = {
  in: "text-success",
  low: "text-success",
  out: "font-semibold text-danger",
  request: "text-link"
};

interface StockLineProps {
  status: StockStatus;
  /** Units left; kept in the props for compatibility while exact counts stay hidden from customers. */
  count?: number;
  className?: string;
}

export function StockLine({ status, className }: StockLineProps) {
  const t = useTranslations("ds");
  const text =
    status === "in" || status === "low" ? t("inStock") : status === "out" ? t("soldOut") : t("onRequest");
  return (
    <span className={cx("inline-flex items-center gap-1.5 text-small font-medium", TEXT[status], className)}>
      <span aria-hidden="true" className={cx("size-2 rounded-full", DOT[status])} />
      {text}
    </span>
  );
}
