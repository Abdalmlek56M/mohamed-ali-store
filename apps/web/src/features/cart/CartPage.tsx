"use client";

import { ShoppingCart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Alert } from "@/components/ds/Alert";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { OrderSummary } from "@/components/ds/OrderSummary";
import { Skeleton } from "@/components/ds/Skeleton";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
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
  const { lines, count, subtotal, refresh, removedNotice } = useCart();

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const empty = mounted && lines.length === 0;

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-5 py-6 md:py-8")}>
      <Breadcrumbs items={[{ label: t("home"), href: "/" }, { label: t("title") }]} />
      <h1 className="font-display text-h1 text-text">{t("title")}</h1>
      {!mounted ? (
        <Skeleton variant="block" className="h-64 w-full rounded-md" />
      ) : empty ? (
        <EmptyState
          className="rounded-md border border-border bg-surface"
          icon={ShoppingCart}
          title={t("empty")}
          description={t("emptyHint")}
          action={<Button href="/products">{t("browse")}</Button>}
        />
      ) : (
        <div className="flex flex-col items-start gap-6 lg:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
            {removedNotice ? <Alert tone="warning">{t("removedNotice")}</Alert> : null}
            <section aria-label={t("linesLabel")} className="rounded-md border border-border bg-surface px-4">
              <CartLines warrantyVisible={warrantyVisible} priceLabels={priceLabels} />
            </section>
            <FreeShipping minimum={freeShippingMinimum} total={subtotal} />
          </div>
          <div className="w-full lg:sticky lg:top-24 lg:w-96 lg:shrink-0">
            <OrderSummary
              itemCount={count}
              subtotal={subtotal}
              shipping={freeShippingReached(freeShippingMinimum, subtotal) ? 0 : null}
              total={subtotal}
              action={
                <div className="flex flex-col gap-2">
                  <Button href="/checkout" size="lg" fullWidth>
                    {t("checkout")}
                  </Button>
                  <CartWhatsAppLink number={whatsAppNumber} />
                  <Button href="/products" variant="ghost" fullWidth>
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
