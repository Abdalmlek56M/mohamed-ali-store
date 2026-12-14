"use client";

import { Cpu, MessageCircle, ShoppingCart } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Price } from "@/components/ds/Price";
import { QuantityStepper } from "@/components/ds/QuantityStepper";
import { cx } from "@/components/ds/variants";
import { useCart } from "@/features/cart/cart-context";
import { clampQuantity } from "@/features/cart/cart-rules";
import { useStickyBar } from "@/features/product/use-sticky-bar";
import { fillTemplate, NEW_TAB, whatsAppUrl } from "@/lib/contact";
import { formatEgp } from "@/lib/format";
import { buildCartLine, buildEffectivePrice, buildTitle } from "./build-view";

interface BuildPurchaseBoxProps {
  build: Schemas["AssemblyPublicView"];
  /** The cart line's warranty label shows only while the shop shows warranty to customers. */
  warrantyVisible: boolean;
  /** Store WhatsApp number (digits) and the build template from settings; no number = no WhatsApp button. */
  whatsApp: { number: string | null; template: string };
  /** Public URL of this page for the message ("" when the store has no domain set). */
  pageUrl: string;
}

/** Price, copies, Add to Cart, Customize in the Builder and WhatsApp; on a phone the price and the cart button also sit in a bottom bar once the main button scrolls away. */
export function BuildPurchaseBox({ build, warrantyVisible, whatsApp, pageUrl }: BuildPurchaseBoxProps) {
  const t = useTranslations("build");
  const td = useTranslations("ds");
  const locale = useLocale();
  const { add } = useCart();
  const [quantity, setQuantity] = useState(1);
  const { mainAction, showBar } = useStickyBar();
  const soldOut = build.copies <= 0;
  const effectivePrice = buildEffectivePrice(build);
  const hasOffer = effectivePrice < build.salePrice;
  const count = clampQuantity({ condition: null, maxQuantity: build.copies }, quantity);
  const line = buildCartLine(build, locale, warrantyVisible, count);
  const title = buildTitle(build, locale);
  const message =
    fillTemplate(whatsApp.template, { item: title, code: build.code, price: formatEgp(effectivePrice, locale), link: pageUrl }) ||
    t("whatsApp", { item: title, code: build.code });
  const whatsAppHref = whatsApp.number ? whatsAppUrl(whatsApp.number, message) : null;

  const cartButton = (className: string) => (
    <Button size="lg" iconStart={ShoppingCart} disabled={soldOut} onClick={() => add(line)} className={className}>
      {soldOut ? td("soldOut") : td("addToCart")}
    </Button>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        {hasOffer ? (
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge tone="sale">{t("offerBadge")}</Badge>
          </div>
        ) : null}
        {count > 1 ? <span className="text-small text-text-3">{t("total")}</span> : null}
        <Price amount={effectivePrice * count} previousAmount={hasOffer ? build.salePrice * count : undefined} showSaving={hasOffer} size="xl" soldOut={soldOut} />
      </div>
      <div className="flex flex-col gap-3 border-t border-border pt-4">
        {!soldOut && build.copies > 1 ? (
          <div className="flex items-center gap-3">
            <span className="text-body font-medium text-text">{t("quantity")}</span>
            <QuantityStepper value={count} max={build.copies} onChange={setQuantity} />
          </div>
        ) : null}
        <div ref={mainAction}>{cartButton("w-full")}</div>
        {whatsAppHref ? (
          <Button href={whatsAppHref} {...NEW_TAB} variant="whatsapp" size="lg" iconStart={MessageCircle} fullWidth>
            {soldOut ? t("askWhatsApp") : t("orderWhatsApp")}
          </Button>
        ) : null}
        <Button href={`/builder?from=${encodeURIComponent(build.code)}`} variant="outline" size="lg" iconStart={Cpu} fullWidth>
          {t("customize")}
        </Button>
      </div>

      <div
        aria-hidden={!showBar}
        inert={!showBar}
        className={cx(
          "fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-border bg-surface px-4 pt-3 pb-safe shadow-lg transition-transform duration-200 ease-standard motion-reduce:transition-none md:hidden",
          showBar ? "translate-y-0" : "translate-y-full"
        )}
      >
        <Price amount={effectivePrice * count} size="md" soldOut={soldOut} className="min-w-0 shrink-0" />
        {cartButton("min-w-0 flex-1")}
      </div>
    </div>
  );
}
