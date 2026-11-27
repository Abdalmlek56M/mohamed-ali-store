import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Price } from "./Price";
import { cx } from "./variants";

interface OrderSummaryProps {
  itemCount: number;
  subtotal: number;
  /** Amount, 0 for free, or null when it is calculated at checkout. */
  shipping: number | null;
  /** Amount taken off (positive number). */
  discount?: number;
  total: number;
  /** Deposit or advance payment due now; shown under the total when above 0. */
  dueNow?: number;
  /** Extra content above the totals (the item list, a coupon box). */
  children?: ReactNode;
  /** The call to action (a Button). */
  action?: ReactNode;
  /** Small print under the action. */
  note?: ReactNode;
  className?: string;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-body text-text-2">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function OrderSummary({ itemCount, subtotal, shipping, discount, total, dueNow, children, action, note, className }: OrderSummaryProps) {
  const t = useTranslations("ds");
  return (
    <section aria-labelledby="order-summary-title" className={cx("flex flex-col gap-4 rounded-md border border-border bg-surface p-4", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="order-summary-title" className="font-display text-h3 text-text">
          {t("orderSummary")}
        </h3>
        <span className="text-small text-text-3">{t("items", { count: itemCount })}</span>
      </div>
      {children}
      <dl className="flex flex-col gap-2">
        <Row label={t("subtotal")}>
          <Price amount={subtotal} size="sm" />
        </Row>
        <Row label={t("shipping")}>
          {shipping === null ? (
            <span className="text-small text-text-3">{t("calculatedAtCheckout")}</span>
          ) : shipping === 0 ? (
            <span className="text-small font-semibold text-success">{t("free")}</span>
          ) : (
            <Price amount={shipping} size="sm" />
          )}
        </Row>
        {discount ? (
          <Row label={t("discount")}>
            <span className="flex items-baseline gap-1 text-success">
              <span aria-hidden="true">−</span>
              <Price amount={discount} size="sm" />
            </span>
          </Row>
        ) : null}
      </dl>
      <div className="flex items-baseline justify-between gap-3 border-t border-border pt-4">
        <span className="text-h4 text-text">{t("total")}</span>
        <Price amount={total} size="xl" />
      </div>
      {dueNow ? (
        <div className="flex items-baseline justify-between gap-3 rounded-sm bg-primary-soft px-3 py-2">
          <span className="text-body font-semibold text-text">{t("dueNow")}</span>
          <Price amount={dueNow} size="sm" />
        </div>
      ) : null}
      {action}
      {note ? <div className="text-caption text-text-3">{note}</div> : null}
    </section>
  );
}
