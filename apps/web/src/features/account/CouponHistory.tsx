"use client";

import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { orderStatusKey } from "@/features/tracking/tracking-steps";
import { Link } from "@/i18n/navigation";
import { formatDate, formatEgp } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchCouponUses } from "./account-api";
import { totalSaved } from "./coupon-history";

/**
 * "Coupons used": every coupon the customer used, with what it took off and the order it was used on. Nothing is shown when
 * there is none (or while loading), so a customer who never used a coupon sees no empty block.
 */
export function CouponHistory() {
  const t = useTranslations("account.coupons");
  const tStatus = useTranslations("orderStatus");
  const locale = useLocale();
  const { state } = useLoad(fetchCouponUses);
  if (state.status !== "ready" || state.data.length === 0) return null;
  const uses = state.data;

  return (
    <section aria-labelledby="coupons-title" className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="coupons-title" className="font-display text-h3 text-text">{t("title")}</h2>
        <Badge tone="success">{t("saved", { amount: formatEgp(totalSaved(uses), locale) })}</Badge>
      </div>
      <ul className="flex flex-col divide-y divide-border">
        {uses.map((use) => (
          <li key={use.orderId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
            <span className="flex min-w-0 flex-col gap-0.5">
              <bdi dir="ltr" className="font-price text-body font-semibold text-text">{use.code}</bdi>
              <span className="text-small text-text-3">
                <Link href={`/account/orders/${use.orderId}`} className="font-price font-semibold text-link hover:text-primary-hover">
                  <bdi dir="ltr">{use.reference}</bdi>
                </Link>{" "}
                · {formatDate(use.usedAtUtc, locale)}
              </span>
            </span>
            <span className="flex items-center gap-2">
              {orderStatusKey(use.orderStatus) === "Cancelled" ? <Badge tone="danger">{tStatus("Cancelled")}</Badge> : null}
              <span className="text-body font-semibold text-text">{t("discount", { amount: formatEgp(use.discount, locale) })}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
