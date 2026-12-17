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
    <section aria-labelledby="order-summary-title" className={cx("flex flex-col gap-4 rounded-2xl border-0 bg-surface p-5 shadow-sm", className)}>
      <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-3.5">
        <h3 id="order-summary-title" className="font-display text-h3 text-text">
          {t("orderSummary")}
        </h3>
        <span className="inline-flex items-center rounded-full bg-primary-soft/80 px-2.5 py-0.5 font-price text-caption font-semibold text-link tabular-nums">
          {t("items", { count: itemCount })}
        </span>
      </div>
      {children}
      <dl className="flex flex-col gap-2.5 border-t border-border/60 pt-3.5">
        <Row label={t("subtotal")}>
          <Price amount={subtotal} size="sm" />
        </Row>
        <Row label={t("shipping")}>
          {shipping === null ? (
            <span className="text-small text-text-3">{t("calculatedAtCheckout")}</span>
          ) : shipping === 0 ? (
            <span className="inline-flex items-center rounded-full bg-success-soft px-2.5 py-0.5 text-caption font-semibold text-success">{t("free")}</span>
          ) : (
            <Price amount={shipping} size="sm" />
          )}
        </Row>
        {discount ? (
          <Row label={t("discount")}>
            <span className="flex items-baseline gap-1 font-semibold text-success">
              <span aria-hidden="true">−</span>
              <Price amount={discount} size="sm" />
            </span>
          </Row>
        ) : null}
      </dl>
      <div className="flex items-baseline justify-between gap-3 border-t border-border pt-4">
        <span className="text-h4 font-bold text-text">{t("total")}</span>
        <Price amount={total} size="xl" />
      </div>
      {dueNow ? (
        <div className="flex items-baseline justify-between gap-3 rounded-xl bg-primary-soft/80 px-3.5 py-2.5 ring-1 ring-link/15">
          <span className="text-body font-semibold text-text">{t("dueNow")}</span>
          <Price amount={dueNow} size="sm" />
        </div>
      ) : null}
      {action}
      {note ? <div className="text-caption leading-relaxed text-text-3">{note}</div> : null}
    </section>
  );
}
