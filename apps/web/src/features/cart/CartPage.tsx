"use client";

import { ShoppingCart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { CartNotices } from "./CartNotices";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { OrderSummary } from "@/components/ds/OrderSummary";
import { Skeleton } from "@/components/ds/Skeleton";
import { BAR_CONTAINER, cx, PAGE_ICON, PAGE_SURFACE } from "@/components/ds/variants";
import type { PriceLabels } from "@/lib/categories";
import { useMounted } from "@/lib/hooks/use-mounted";
import { useCart } from "./cart-context";
import { CartLines } from "./CartLines";
import { CartWhatsAppLink } from "./CartWhatsAppLink";
import { FreeShipping } from "./FreeShipping";
import { freeShippingReached } from "./free-shipping";

interface CartPageProps {
  whatsAppNumber: string | null;
  freeShippingMinimum: number | null;
  warrantyVisible: boolean;
  priceLabels?: PriceLabels | null;
}

/** The full cart: lines on one side, the sticky order summary with Checkout and "Order on WhatsApp" on the other. */
export function CartPage({ whatsAppNumber, freeShippingMinimum, warrantyVisible, priceLabels }: CartPageProps) {
  const t = useTranslations("cart");
  const mounted = useMounted();
  const { lines, count, subtotal, refresh, notice } = useCart();

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const empty = mounted && lines.length === 0;

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-6 py-6 md:py-8")}>
      <Breadcrumbs items={[{ label: t("home"), href: "/" }, { label: t("title") }]} />
      <div className={cx(PAGE_SURFACE, "flex flex-wrap items-center gap-3 p-4 sm:px-6 sm:py-5")}>
        <span className={PAGE_ICON}><ShoppingCart size={24} aria-hidden /></span>
        <h1 className="font-display text-h1 font-bold text-text">{t("title")}</h1>
        {mounted && count > 0 ? (
          <span className="inline-flex items-center rounded-full bg-primary-soft/80 px-3 py-1 font-price text-small font-semibold text-link ring-1 ring-link/15">
            {count}
          </span>
        ) : null}
      </div>
      {!mounted ? (
        <Skeleton variant="block" className="h-64 w-full rounded-2xl" />
      ) : empty ? (
        <EmptyState
          className="rounded-2xl border-0 bg-surface shadow-xs"
          icon={ShoppingCart}
          title={t("empty")}
          description={notice ? t(notice.boardRemoved ? "boardRemoved" : notice.bundleRemoved ? "bundleRemoved" : "removedNotice") : t("emptyHint")}
          action={<Button href="/products" className="rounded-xl">{t("browse")}</Button>}
        />
      ) : (
        <div className="flex flex-col items-start gap-6 lg:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
            <CartNotices notice={notice} />
            <section aria-label={t("linesLabel")} className="rounded-2xl border-0 bg-surface px-5 py-1 shadow-sm">
              <CartLines warrantyVisible={warrantyVisible} priceLabels={priceLabels} />
            </section>
            <FreeShipping minimum={freeShippingMinimum} total={subtotal} />
          </div>
          <div className="w-full lg:sticky lg:top-24 lg:w-[400px] lg:shrink-0">
            <OrderSummary
              itemCount={count}
              subtotal={subtotal}
              shipping={freeShippingReached(freeShippingMinimum, subtotal) ? 0 : null}
              total={subtotal}
              action={
                <div className="flex flex-col gap-2.5">
                  <Button href="/checkout" size="lg" fullWidth className="min-h-[46px] rounded-xl">
                    {t("checkout")}
                  </Button>
                  <CartWhatsAppLink number={whatsAppNumber} />
                  <Button href="/products" variant="outline" fullWidth className="min-h-[44px] rounded-xl">
                    {t("continue")}
                  </Button>
                </div>
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
