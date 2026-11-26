"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CounterGallery } from "@/components/store/CounterGallery";
import { InlineNotifyMe } from "@/components/store/InlineNotifyMe";
import { PriceTagRow } from "@/components/store/PriceTagRow";
import { Ticket } from "@/components/store/Ticket";
import { BreadcrumbLine } from "@/components/ui/BreadcrumbLine";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ChoiceRadioRow } from "@/components/ui/ChoiceRow";
import { ConditionBadge } from "@/components/ui/ConditionBadge";
import { CartIcon, ChevronDownIcon, WhatsAppIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { StockDot } from "@/components/ui/StockDot";
import { useCart } from "@/features/cart/cart-context";
import type { PriceOption } from "@/features/cart/cart-rules";
import { formatAmount } from "@/lib/format";
import { localizedName } from "@/lib/localized-name";
import { DEMO_CATEGORIES, DEMO_ITEMS, type DemoItem, type LocalizedText } from "./demo-data";

export interface ProductDesignProps {
  item: DemoItem;
  homeHref: string;
  catalogHref: (category?: string) => string;
  productHref: (slug: string) => string;
}

function pickLocale(text: LocalizedText, locale: string): string {
  return locale === "ar" ? text.ar : text.en;
}

/**
 * Finished Product Page design (`brief.md §4` & owner rules):
 * - ZERO `MA-xxxx` codes, ZERO warranty lines (`warrantyEnabled = false`).
 * - Desktop: vertical-thumb `CounterGallery` at `start` + purchase `Ticket` at `end`.
 * - Phone: single column with a fixed bottom action bar (`price + add to cart + WhatsApp`).
 * - Below: full-width 2-column specification ledger, clean FAQ disclosures, and related items as `PriceTagRow`s.
 */
export function ProductDesign({ item, homeHref, catalogHref, productHref }: ProductDesignProps) {
  const locale = useLocale();
  const t = useTranslations("kitPages.product");
  const tCart = useTranslations("cart");
  const tCat = useTranslations("catalog");
  const cart = useCart();

  const [selectedOption, setSelectedOption] = useState<PriceOption>("Alone");
  const [qty, setQty] = useState(1);
  const ticketRef = useRef<HTMLDivElement>(null);

  const currency = locale === "ar" ? "ج.م" : "EGP";
  const formatPriceMeta = (amount: number) => `${formatAmount(amount)} ${currency}`;

  const activeUnitPrice =
    selectedOption === "InBuild"
      ? item.contextPrices.inBuild
      : selectedOption === "WithBoard" && item.contextPrices.withBoard !== undefined
        ? item.contextPrices.withBoard
        : item.contextPrices.alone;

  const previousForOption = selectedOption === "Alone" ? item.previousPrice ?? null : null;

  const parentCategory = DEMO_CATEGORIES.find((cat) => cat.slug === item.categorySlug);

  const relatedItems = DEMO_ITEMS.filter((candidate) => candidate.slug !== item.slug && candidate.categorySlug === item.categorySlug)
    .sort((a, b) => Number(Boolean(a.soldOut)) - Number(Boolean(b.soldOut)))
    .slice(0, 4);

  function addCurrentToCart() {
    if (item.soldOut) return;
    cart.add({
      kind: "Item",
      code: `${item.slug}-${selectedOption}`,
      modelName: item.name,
      condition: item.condition,
      warrantyLabel: null,
      thumbnailStorageKey: null,
      priceOption: selectedOption,
      unitPrice: activeUnitPrice,
      quantity: qty,
      maxQuantity: Math.max(1, item.stockCount)
    });
  }

  function addRelatedToCart(rel: DemoItem) {
    cart.add({
      kind: "Item",
      code: rel.slug,
      modelName: rel.name,
      condition: rel.condition,
      warrantyLabel: null,
      thumbnailStorageKey: null,
      priceOption: "Alone",
      unitPrice: rel.price,
      quantity: 1,
      maxQuantity: Math.max(1, rel.stockCount)
    });
  }

  const whatsAppHref = `https://wa.me/201021784472?text=${encodeURIComponent(item.name)}`;

  const stockLabel = item.soldOut
    ? t("soldOutState")
    : item.condition === "Used" || item.stockCount === 1
      ? t("inStockSingle")
      : t("inStockCount", { count: item.stockCount });

  return (
    <div className="shell flex flex-col gap-10 pb-24 pt-6 md:gap-14 md:py-8 lg:pb-12">
      <div className="flex flex-col gap-4">
        <BreadcrumbLine
          backHref={catalogHref(item.categorySlug)}
          ariaLabel={tCat("breadcrumb")}
          titleDir="ltr"
          items={[
            { label: tCat("home"), href: homeHref },
            ...(parentCategory
              ? [{ label: localizedName(parentCategory, locale), href: catalogHref(parentCategory.slug) }]
              : []),
            { label: item.name }
          ]}
        />

        {/* Top 2-Column Stage: CounterGallery (start) + Purchase Ticket (end) */}
        <div className="grid items-start gap-6 lg:grid-cols-[1.14fr_0.86fr] lg:gap-x-8 lg:gap-y-4">
          <div className="min-w-0 lg:col-start-1 lg:row-start-1">
            <CounterGallery
              key={item.slug}
              images={item.photos.map((src, idx) => ({
                src,
                alt: `${item.name} — ${idx + 1}`
              }))}
            />
          </div>

          <div ref={ticketRef} className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <Ticket
              featured={!item.soldOut}
              soldOut={item.soldOut}
              total={activeUnitPrice * qty}
              previousTotal={previousForOption ? previousForOption * qty : null}
              totalLabel={t("selectedPrice")}
              actions={
                item.soldOut ? (
                  <div className="flex w-full flex-col gap-2.5">
                    <InlineNotifyMe target={{ modelName: item.name, condition: item.condition }} demoOnly />
                    <ButtonLink href={whatsAppHref} external variant="secondary" icon={WhatsAppIcon} className="w-full">
                      {t("whatsAppAsk")}
                    </ButtonLink>
                  </div>
                ) : (
                  <div className="flex w-full flex-col gap-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {item.stockCount > 1 ? (
                        <QuantityStepper
                          value={qty}
                          max={item.stockCount}
                          onChange={setQty}
                          label={tCart("quantity")}
                          decreaseLabel={tCart("decrease")}
                          increaseLabel={tCart("increase")}
                        />
                      ) : null}
                      <Button variant="primary" icon={CartIcon} className="flex-1" onClick={addCurrentToCart}>
                        {tCart("add")}
                      </Button>
                    </div>
                    <ButtonLink href={whatsAppHref} external variant="whatsapp" icon={WhatsAppIcon} className="w-full">
                      {t("whatsAppAsk")}
                    </ButtonLink>
                  </div>
                )
              }
            >
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span dir="ltr" className="price-num text-xs font-black tracking-wider text-blue-text uppercase">
                      {item.brand}
                    </span>
                    <div className="flex items-center gap-3">
                      <StockDot available={!item.soldOut} label={stockLabel} />
                      <ConditionBadge condition={item.condition} />
                    </div>
                  </div>
                  <h1 dir="ltr" className="m-0 text-start type-display-title text-fg [unicode-bidi:isolate]">
                    {item.name}
                  </h1>
                </div>

                {/* Context Prices as full-width ChoiceRadioRows (`brief.md §4 & §4.1`) */}
                {!item.soldOut ? (
                  <div role="radiogroup" aria-label={t("contextHeading")} className="flex flex-col gap-2 border-t border-line pt-3">
                    <span className="text-xs font-semibold text-muted">{t("contextHeading")}</span>
                    <ChoiceRadioRow
                      name={`ctx-${item.slug}`}
                      value="InBuild"
                      label={t("contextInBuild")}
                      note={t("contextInBuildNote")}
                      meta={formatPriceMeta(item.contextPrices.inBuild)}
                      selected={selectedOption === "InBuild"}
                      onSelect={() => setSelectedOption("InBuild")}
                    />
                    {item.contextPrices.withBoard !== undefined ? (
                      <ChoiceRadioRow
                        name={`ctx-${item.slug}`}
                        value="WithBoard"
                        label={t("contextWithBoard")}
                        note={t("contextWithBoardNote")}
                        meta={formatPriceMeta(item.contextPrices.withBoard)}
                        selected={selectedOption === "WithBoard"}
                        onSelect={() => setSelectedOption("WithBoard")}
                      />
                    ) : null}
                    <ChoiceRadioRow
                      name={`ctx-${item.slug}`}
                      value="Alone"
                      label={t("contextAlone")}
                      note={t("contextAloneNote")}
                      meta={formatPriceMeta(item.contextPrices.alone)}
                      selected={selectedOption === "Alone"}
                      onSelect={() => setSelectedOption("Alone")}
                    />
                  </div>
                ) : null}
              </div>
            </Ticket>
          </div>

          <p className="m-0 min-w-0 border-s-2 border-blue ps-3.5 text-sm leading-6 text-muted lg:col-start-1 lg:row-start-2">
            {pickLocale(item.summary, locale)}
          </p>
        </div>
      </div>

      {/* Full-Width Specification Ledger Table (`brief.md §4` — zero icon circles, zero boxed cards) */}
      <section aria-labelledby="product-specs-heading" className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <h2 id="product-specs-heading" className="m-0 type-section-title text-fg">
            {t("specsTitle")}
          </h2>
          <div className="diagonal-divider w-40" />
        </div>

        <div className="overflow-hidden rounded-md border border-line bg-panel">
          <table className="w-full border-collapse text-sm">
            <tbody className="divide-y divide-line">
              {item.specs.map((spec) => {
                const rawVal = typeof spec.value === "string" ? spec.value : pickLocale(spec.value, locale);
                return (
                  <tr key={spec.key} className="transition-colors duration-150 hover:bg-panel-raised/60">
                    <th
                      scope="row"
                      className="w-[38%] bg-panel-raised/40 px-4 py-3 text-start text-xs font-semibold text-muted sm:w-[28%]"
                    >
                      {pickLocale(spec.label, locale)}
                    </th>
                    <td
                      dir={spec.ltr ? "ltr" : undefined}
                      className={`px-4 py-3 text-start font-bold text-fg ${spec.ltr ? "price-num [unicode-bidi:isolate]" : ""}`}
                    >
                      {rawVal}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Clean Flat Border-Separated FAQs */}
      <section aria-labelledby="product-faq-heading" className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <h2 id="product-faq-heading" className="m-0 type-section-title text-fg">
            {t("faqTitle")}
          </h2>
          <div className="diagonal-divider w-40" />
        </div>

        <div className="divide-y divide-line border-y border-line">
          {item.faqs.map((faq, idx) => (
            <details key={faq.id} open={idx === 0} className="group py-3.5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-extrabold text-fg hover:text-blue-text [&::-webkit-details-marker]:hidden">
                <span>{pickLocale(faq.question, locale)}</span>
                <span aria-hidden="true" className="shrink-0 text-muted transition-transform duration-150 group-open:rotate-180 group-open:text-blue-text">
                  <ChevronDownIcon size={16} />
                </span>
              </summary>
              <p className="m-0 pt-2.5 text-sm leading-6 text-muted">{pickLocale(faq.answer, locale)}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Related Items as PriceTagRows */}
      {relatedItems.length > 0 ? (
        <section aria-labelledby="product-related-heading" className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <h2 id="product-related-heading" className="m-0 type-section-title text-fg">
              {t("relatedTitle")}
            </h2>
            <div className="diagonal-divider w-40" />
          </div>

          <div className="flex flex-col">
            {relatedItems.map((rel) => (
              <PriceTagRow
                key={rel.slug}
                href={productHref(rel.slug)}
                name={rel.name}
                condition={rel.condition}
                price={rel.price}
                previousPrice={rel.previousPrice}
                deal={rel.deal}
                soldOut={rel.soldOut}
                imageSrc={rel.photos[0]}
                onAdd={rel.soldOut ? undefined : () => addRelatedToCart(rel)}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Phone Fixed Bottom Purchase Bar (`brief.md §4`: price + add to cart + WhatsApp) */}
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t-2 border-line-strong bg-panel px-4 py-2.5 lg:hidden">
        <div className="mx-auto flex max-w-[640px] items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <Price
              amount={activeUnitPrice * qty}
              previousAmount={previousForOption ? previousForOption * qty : null}
              size="md"
              tone={item.deal ? "deal" : "default"}
              soldOut={item.soldOut}
            />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {item.soldOut ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => ticketRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
              >
                {t("notifyJump")}
              </Button>
            ) : (
              <Button variant="primary" size="sm" icon={CartIcon} onClick={addCurrentToCart}>
                {tCart("add")}
              </Button>
            )}
            <ButtonLink
              href={whatsAppHref}
              external
              variant="whatsapp"
              size="md"
              iconOnly
              icon={WhatsAppIcon}
              label={t("whatsAppAsk")}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
