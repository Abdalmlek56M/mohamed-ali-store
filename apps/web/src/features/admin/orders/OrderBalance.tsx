import { useLocale, useTranslations } from "next-intl";
import { WalletCards } from "lucide-react";
import { ICON_STROKE } from "@/components/ds/variants";
import { formatEgp } from "@/lib/format";
import type { Order } from "./orders-api";
import { paymentOpen } from "./order-rules";

/** Show the recorded figures without inferring a payment or computing a second balance. */
export function OrderBalance({ order }: { order: Order }) {
  const t = useTranslations("admin.orders.detail.money");
  const locale = useLocale();
  const showRemaining = paymentOpen(order) && order.remaining > 0 && order.paidAmount > 0;
  return (
    <dl className="m-0 flex flex-col gap-1.5 rounded-xl bg-primary-soft/70 px-3 py-2.5 text-small">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <dt className="flex items-center gap-2 font-semibold text-text">
          <WalletCards className="size-5 text-link" strokeWidth={ICON_STROKE} aria-hidden />
          {t("total")}
        </dt>
        <dd className="m-0 font-price text-h3 font-bold tabular-nums text-text [overflow-wrap:anywhere]">
          <bdi dir="ltr">{formatEgp(order.total, locale)}</bdi>
        </dd>
      </div>
      {order.paidAmount > 0 && order.paidAmount !== order.total && (
        <div className="flex flex-wrap justify-between gap-x-2 text-text-2">
          <dt>{t("paid")}</dt>
          <dd dir="ltr" className="m-0 font-price tabular-nums">{formatEgp(order.paidAmount, locale)}</dd>
        </div>
      )}
      {order.refundedAmount > 0 && (
        <div className="flex flex-wrap justify-between gap-x-2 text-text-2">
          <dt>{t("refunded")}</dt>
          <dd dir="ltr" className="m-0 font-price tabular-nums">{formatEgp(order.refundedAmount, locale)}</dd>
        </div>
      )}
      {showRemaining && (
        <div className="flex flex-wrap justify-between gap-x-2 border-t border-border pt-1.5 font-bold text-text">
          <dt>{t("remaining")}</dt>
          <dd dir="ltr" className="m-0 font-price tabular-nums">{formatEgp(order.remaining, locale)}</dd>
        </div>
      )}
    </dl>
  );
}
