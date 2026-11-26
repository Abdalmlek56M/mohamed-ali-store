"use client";

import { Cpu, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ChoiceTile } from "@/components/ds/ChoiceTile";
import { Price } from "@/components/ds/Price";
import { QuantityStepper } from "@/components/ds/QuantityStepper";
import { cx } from "@/components/ds/variants";
import { clampQuantity, itemLine, type PriceOption } from "@/features/cart/cart-rules";
import type { Condition } from "@/lib/condition";
import { fillTemplate, whatsAppUrl } from "@/lib/contact";
import { formatAmount, formatEgp } from "@/lib/format";
import { PurchaseAction } from "./PurchaseAction";
import { defaultOption, isBuildOnly, offeredOptions, priceChoices, priceOf, type Prices } from "./price-options";
import { previousTotal, purchaseMode, showsQuantity, showsStickyBar } from "./product-rules";

export interface PurchaseItem {
  code: string;
  modelName: string;
  condition: Condition;
  /** Already empty while the store's warranty switch is off. */
  warrantyLabel: string | null;
  thumbnailStorageKey: string | null;
  available: number;
  prices: Prices;
  /** The sale prices the category offers, in order; the buyer sees and buys only these. */
  priceOptions: readonly string[];
}

interface PurchaseBoxProps {
  item: PurchaseItem;
  /** Store WhatsApp number (digits) and the product template from settings; no number = no WhatsApp button. */
  whatsApp: { number: string | null; template: string };
  /** Public URL of this page for the message ("" when the store has no domain set). */
  pageUrl: string;
  locale: string;
}

const OPTION_KEY: Record<PriceOption, "inBuild" | "withBoard" | "alone"> = { InBuild: "inBuild", WithBoard: "withBoard", Alone: "alone" };

/** Price, price options, quantity, the main action and the WhatsApp button; on a phone the price and the action also sit in a bottom bar once the main button scrolls away. */
export function PurchaseBox({ item, whatsApp, pageUrl, locale }: PurchaseBoxProps) {
  const t = useTranslations("product");
  const td = useTranslations("ds");
  const offered = offeredOptions(item.priceOptions);
  const [option, setOption] = useState<PriceOption>(() => defaultOption(offered));
  const [quantity, setQuantity] = useState(1);
  const [barVisible, setBarVisible] = useState(false);
  const [footerInView, setFooterInView] = useState(false);
  const showBar = barVisible && !footerInView;
  const mainAction = useRef<HTMLDivElement>(null);

  const choices = priceChoices(item.prices, offered);
  const unitPrice = priceOf(item.prices, option);
  const soldOut = item.available <= 0;
  const buildOnly = isBuildOnly(offered);
  const mode = purchaseMode(soldOut, buildOnly);
  const maxQuantity = item.condition === "Used" ? 1 : item.available;
  const count = clampQuantity({ condition: item.condition, maxQuantity }, quantity);
  const line = itemLine(item, option, unitPrice, count);
  const currency = td("currency");

  useEffect(() => {
    const target = mainAction.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setBarVisible(showsStickyBar({ isIntersecting: entry.isIntersecting, top: entry.boundingClientRect.top }));
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  // The phone bar steps aside once the footer is on screen, so it never covers the footer's last row.
  useEffect(() => {
    const footer = document.getElementById("site-footer");
    if (!footer) return;
    const observer = new IntersectionObserver(([entry]) => setFooterInView(Boolean(entry?.isIntersecting)));
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  const message =
    fillTemplate(whatsApp.template, { item: item.modelName, code: item.code, price: formatEgp(unitPrice, locale), link: pageUrl }) ||
    t("whatsApp", { item: item.modelName, code: item.code });
  const whatsAppHref = whatsApp.number ? whatsAppUrl(whatsApp.number, message) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        {count > 1 ? <span className="text-small text-text-3">{t("price.total")}</span> : null}
        <Price amount={unitPrice * count} previousAmount={previousTotal(item.prices.alone, unitPrice, count)} size="xl" showSaving soldOut={soldOut} />
      </div>

      {choices.length > 0 ? (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 text-h4 text-text">{t("price.legend")}</legend>
          {choices.map((choice) => {
            const saving = item.prices.alone - choice.price;
            return (
              <ChoiceTile
                key={choice.option}
                name="price-option"
                value={choice.option}
                checked={option === choice.option}
                onChange={() => setOption(choice.option)}
                title={t(`price.${OPTION_KEY[choice.option]}`)}
                description={t(`price.${OPTION_KEY[choice.option]}Help`)}
                trailing={
                  <span className="flex flex-col items-end gap-1">
                    <span className="font-price tabular-nums">
                      <bdi>{formatAmount(choice.price)}</bdi> <span className="font-sans text-caption">{currency}</span>
                    </span>
                    {saving > 0 ? <Badge tone="success">{t("price.save", { amount: `${formatAmount(saving)} ${currency}` })}</Badge> : null}
                  </span>
                }
              />
            );
          })}
        </fieldset>
      ) : null}

      {buildOnly ? <p className="text-body text-text-2">{t("buildOnly.note")}</p> : null}

      <div className="flex flex-col gap-3">
        {showsQuantity(item, mode) ? (
          <div className="flex items-center gap-3">
            <span className="text-body font-medium text-text">{t("quantity.label")}</span>
            <QuantityStepper value={count} max={maxQuantity} onChange={setQuantity} />
          </div>
        ) : null}
        <div ref={mainAction}>
          <PurchaseAction mode={mode} line={line} className="w-full" />
        </div>
        {whatsAppHref ? (
          <Button href={whatsAppHref} target="_blank" rel="noreferrer" variant="whatsapp" size="lg" iconStart={MessageCircle} fullWidth>
            {soldOut ? t("askWhatsApp") : t("orderWhatsApp")}
          </Button>
        ) : null}
        {mode === "cart" ? (
          <Button href={`/builder?parts=${encodeURIComponent(item.code)}`} variant="link" iconStart={Cpu} className="self-start text-small">
            {t("fitsMyPc")}
          </Button>
        ) : null}
      </div>

      <div
        aria-hidden={!showBar}
        inert={!showBar}
        className={cx(
          "fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-border bg-surface px-4 pt-3 pb-safe shadow-lg transition-transform duration-200 ease-standard motion-reduce:transition-none md:hidden",
          showBar ? "translate-y-0" : "translate-y-full"
        )}
      >
        <Price amount={unitPrice * count} size="md" soldOut={soldOut} className="min-w-0 shrink-0" />
        <PurchaseAction mode={mode} line={line} className="min-w-0 flex-1" />
      </div>
    </div>
  );
}
