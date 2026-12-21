"use client";

import { Cpu, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AnimatedPrice } from "@/components/ds/AnimatedPrice";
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
import { useStickyBar } from "./use-sticky-bar";
import { defaultOption, isBuildOnly, offeredOptions, priceChoices, resolvePriceLabels, type Prices } from "./price-options";
import { unitQuote } from "./comparison-rules";
import type { PriceLabels } from "@/lib/categories";
import { previousTotal, purchaseMode, showsQuantity } from "./product-rules";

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
  priceLabels?: PriceLabels | null;
  offerPrice?: number | null;
  offerEndsAtUtc?: string | null;
}

interface PurchaseBoxProps {
  item: PurchaseItem;
  /** Store WhatsApp number (digits) and the product template from settings; no number = no WhatsApp button. */
  whatsApp: { number: string | null; template: string };
  /** Public URL of this page for the message ("" when the store has no domain set). */
  pageUrl: string;
  locale: string;
  /** Optional custom pricing tier labels (category override and store global default). */
  categoryPriceLabels?: PriceLabels | null;
  storePriceLabels?: PriceLabels | null;
}

const OPTION_KEY: Record<PriceOption, "inBuild" | "withBoard" | "alone"> = { InBuild: "inBuild", WithBoard: "withBoard", Alone: "alone" };

/** Price, price options, quantity, the main action and the WhatsApp button; on a phone the price and the action also sit in a bottom bar once the main button scrolls away. */
export function PurchaseBox({ item, whatsApp, pageUrl, locale, categoryPriceLabels, storePriceLabels }: PurchaseBoxProps) {
  const t = useTranslations("product");
  const td = useTranslations("ds");
  const offered = offeredOptions(item.priceOptions);
  const [option, setOption] = useState<PriceOption>(() => defaultOption(offered));
  const [quantity, setQuantity] = useState(1);
  const { mainAction, showBar } = useStickyBar();
  const tierLabels = resolvePriceLabels(locale, item.priceLabels ?? categoryPriceLabels, storePriceLabels, {
    Alone: t("price.alone"),
    WithBoard: t("price.withBoard"),
    InBuild: t("price.inBuild")
  });

  const choices = priceChoices(item.prices, offered);
  const { price: unitPrice, previousPrice } = unitQuote(item, option);
  const hasOffer = previousPrice !== undefined;
  const soldOut = item.available <= 0;
  const buildOnly = isBuildOnly(offered);
  const mode = purchaseMode(soldOut, buildOnly);
  const maxQuantity = item.condition === "Used" ? 1 : item.available;
  const count = clampQuantity({ condition: item.condition, maxQuantity }, quantity);
  const line = itemLine(item, option, unitPrice, count);
  const currency = td("currency");
  const prevTotal = hasOffer ? previousPrice * count : previousTotal(item.prices.alone, unitPrice, count);

  const message =
    fillTemplate(whatsApp.template, { item: item.modelName, code: item.code, price: formatEgp(unitPrice, locale), link: pageUrl }) ||
    t("whatsApp", { item: item.modelName, code: item.code });
  const whatsAppHref = whatsApp.number ? whatsAppUrl(whatsApp.number, message) : null;

  return (
    <div className="mas-product-detail flex flex-col gap-4" data-mas-price={unitPrice} data-selected-option={option} data-mas-stock={soldOut ? "out" : "in"}>
      <div className="flex flex-col gap-1">
        {hasOffer ? (
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge tone="sale">{t("offer.badge")}</Badge>
            {item.offerEndsAtUtc ? (
              <span className="text-caption text-text-3">
                {t("offer.endsOn", { date: new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", { dateStyle: "medium" }).format(new Date(item.offerEndsAtUtc)) })}
              </span>
            ) : null}
          </div>
        ) : null}
        {count > 1 ? <span className="text-small text-text-3">{t("price.total")}</span> : null}
        <span className="mas-price-final" data-mas-final-price={unitPrice * count}>
          <AnimatedPrice productAmount amount={unitPrice * count} previousAmount={prevTotal} size="xl" showSaving soldOut={soldOut} />
        </span>
      </div>

      {choices.length === 0 && (option !== "Alone" || item.priceLabels) ? (
        <p className="break-words text-small text-text-2">{tierLabels[option]}</p>
      ) : null}
      {choices.length > 0 ? (
        <fieldset className="m-0 flex flex-col gap-2.5 rounded-md border border-border/60 bg-surface-2/70 p-4">
          <legend className="mb-1 text-h4 font-bold text-text">{t("price.legend")}</legend>
          {choices.map((choice) => {
            const shown = unitQuote(item, choice.option).price;
            const saving = item.prices.alone - shown;
            return (
              <ChoiceTile
                key={choice.option}
                name="price-option"
                value={choice.option}
                checked={option === choice.option}
                onChange={() => setOption(choice.option)}
                title={tierLabels[choice.option]}
                description={t(`price.${OPTION_KEY[choice.option]}Help`)}
                trailing={
                  <span className="flex flex-col items-end gap-1">
                    <span className="font-price tabular-nums">
                      <bdi>{formatAmount(shown)}</bdi> <span className="font-sans text-caption">{currency}</span>
                    </span>
                    {saving > 0 ? <Badge tone="success">{t("price.save", { amount: `${formatAmount(saving)} ${currency}` })}</Badge> : null}
                  </span>
                }
              />
            );
          })}
          {count > 1 ? (
            <div className="mt-1 flex items-center justify-between border-t border-border/70 pt-2.5 text-small">
              <span className="text-text-2">{t("price.total")} (×{count})</span>
              <Price amount={unitPrice * count} size="md" soldOut={soldOut} />
            </div>
          ) : null}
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
        <div ref={mainAction} className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_auto]">
          <PurchaseAction mode={mode} line={line} className="w-full rounded-2xl shadow-sm" />
          {whatsAppHref ? (
            <Button
              href={whatsAppHref}
              target="_blank"
              rel="noreferrer"
              variant="whatsapp"
              size="lg"
              iconStart={MessageCircle}
              className="min-h-[46px] w-full rounded-2xl px-5 shadow-xs sm:w-auto"
            >
              {soldOut ? t("askWhatsApp") : t("orderWhatsApp")}
            </Button>
          ) : null}
        </div>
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
