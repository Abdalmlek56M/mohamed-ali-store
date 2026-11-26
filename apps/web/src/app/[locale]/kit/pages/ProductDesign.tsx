"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CounterGallery } from "@/components/store/CounterGallery";
import { InlineNotifyMe } from "@/components/store/InlineNotifyMe";
import { ProductCarousel } from "@/components/store/ProductCarousel";
import { Ticket } from "@/components/store/Ticket";
import { discountPercent } from "@/components/store/product-card-rules";
import { BreadcrumbLine } from "@/components/ui/BreadcrumbLine";
import { Button, ButtonLink, IconButton } from "@/components/ui/Button";
import { ChoiceRadioRow } from "@/components/ui/ChoiceRow";
import { ConditionBadge } from "@/components/ui/ConditionBadge";
import { BoxIcon, CartIcon, ChevronDownIcon, ShareIcon, TruckIcon, WalletIcon, WhatsAppIcon } from "@/components/ui/icons";
import { PaymentMarks } from "@/components/ui/PaymentMarks";
import { Price } from "@/components/ui/Price";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { StockDot } from "@/components/ui/StockDot";
import { Tabs } from "@/components/ui/Tabs";
import { useCart } from "@/features/cart/cart-context";
import { FavouriteButton } from "@/features/favourites/FavouriteButton";
import type { PriceOption } from "@/features/cart/cart-rules";
import { formatAmount } from "@/lib/format";
import { localizedName } from "@/lib/localized-name";
import { itemCartLine } from "./demo-cart";
import { DEMO_CATEGORIES, DEMO_ITEMS, DEMO_PAYMENT_METHODS, type DemoItem, type LocalizedText } from "./demo-data";
import { DemoProductCard } from "./DemoProductCard";

export interface ProductDesignProps {
  item: DemoItem;
  homeHref: string;
  catalogHref: (category?: string) => string;
  productHref: (slug: string) => string;
}

type TabKey = "description" | "specs" | "faq";

const pick = (text: LocalizedText, locale: string): string => (locale === "ar" ? text.ar : text.en);

/**
 * Product page (`brief.md §4`), a classic store page: breadcrumbs; gallery (thumbnails, hover zoom, full-screen viewer) beside the
 * purchase ticket (sell-mode choices, quantity, add to cart, WhatsApp, wishlist, share); feature icons and payment marks; description /
 * specs / FAQ in tabs; related and recently viewed carousels. Sold out: inline "بلّغني" (phone only). Phone: sticky bottom bar.
 * No item code and no warranty line anywhere.
 */
export function ProductDesign({ item, homeHref, catalogHref, productHref }: ProductDesignProps) {
  const locale = useLocale();
  const t = useTranslations("kitPages.product");
  const tHome = useTranslations("kitPages.home");
  const tc = useTranslations("store.carousel");
  const tCart = useTranslations("cart");
  const tCat = useTranslations("catalog");
  const cart = useCart();

  const [option, setOption] = useState<PriceOption>("Alone");
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState<TabKey>("description");
  const [shared, setShared] = useState(false);
  const ticketRef = useRef<HTMLDivElement>(null);

  const currency = locale === "ar" ? "ج.م" : "EGP";
  const priceMeta = (amount: number) => `${formatAmount(amount)} ${currency}`;

  const unitPrice =
    option === "InBuild" ? item.contextPrices.inBuild : option === "WithBoard" && item.contextPrices.withBoard !== undefined ? item.contextPrices.withBoard : item.contextPrices.alone;
  const previousUnit = option === "Alone" ? (item.previousPrice ?? null) : null;
  const percent = item.soldOut ? null : discountPercent(unitPrice, previousUnit);

  const parent = DEMO_CATEGORIES.find((cat) => cat.slug === item.categorySlug);
  const related = DEMO_ITEMS.filter((candidate) => candidate.slug !== item.slug && candidate.categorySlug === item.categorySlug).slice(0, 8);
  const recentlyViewed = DEMO_ITEMS.filter((candidate) => candidate.slug !== item.slug && candidate.categorySlug !== item.categorySlug).slice(0, 8);

  const whatsAppHref = `https://wa.me/201021784472?text=${encodeURIComponent(item.name)}`;
  const stockLabel = item.soldOut ? t("soldOutState") : item.condition === "Used" || item.stockCount === 1 ? t("inStockSingle") : t("inStockCount", { count: item.stockCount });

  function addToCart() {
    if (!item.soldOut) cart.add(itemCartLine(item, option, unitPrice, qty));
  }

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: item.name, url });
      else {
        await navigator.clipboard.writeText(url);
        setShared(true);
        window.setTimeout(() => setShared(false), 2500);
      }
    } catch {
      // The share sheet was dismissed or the clipboard is unavailable: nothing to report.
    }
  }

  const features = [
    { id: "shipping", icon: <TruckIcon size={20} />, text: t("featureShipping") },
    { id: "pickup", icon: <BoxIcon size={20} />, text: t("featurePickup") },
    { id: "payment", icon: <WalletIcon size={20} />, text: t("featurePayment") }
  ];

  return (
    <div className="shell flex flex-col gap-10 pb-28 pt-5 md:gap-14 md:pt-7 lg:pb-12">
      <div className="flex flex-col gap-4">
        <BreadcrumbLine
          backHref={catalogHref(item.categorySlug)}
          ariaLabel={tCat("breadcrumb")}
          titleDir="ltr"
          items={[
            { label: tCat("home"), href: homeHref },
            ...(parent ? [{ label: localizedName(parent, locale), href: catalogHref(parent.slug) }] : []),
            { label: item.name }
          ]}
        />

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10">
          <CounterGallery key={item.slug} images={item.photos.map((src, index) => ({ src, alt: `${item.name} — ${index + 1}` }))} />

          <div ref={ticketRef} className="flex min-w-0 flex-col gap-4">
            <Ticket
              featured={!item.soldOut}
              soldOut={item.soldOut}
              total={unitPrice * qty}
              previousTotal={previousUnit ? previousUnit * qty : null}
              totalLabel={t("selectedPrice")}
              actions={
                item.soldOut ? (
                  <div id="notify" className="flex w-full scroll-mt-28 flex-col gap-2.5">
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
                      <Button variant="primary" icon={CartIcon} className="min-w-0 flex-1" onClick={addToCart}>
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
                    <span dir="ltr" className="price-num text-xs font-black uppercase tracking-wider text-blue-text">
                      {item.brand}
                    </span>
                    <div className="flex items-center gap-3">
                      <StockDot available={!item.soldOut} label={stockLabel} />
                      <ConditionBadge condition={item.condition} />
                      {percent !== null ? <span dir="ltr" className="tag-cut-blue price-num">{`-${percent}%`}</span> : null}
                    </div>
                  </div>
                  <h1 className="m-0 text-start type-display-title text-fg [unicode-bidi:isolate]">{item.name}</h1>
                </div>

                {!item.soldOut ? (
                  <div role="radiogroup" aria-label={t("contextHeading")} className="flex flex-col gap-2 border-t border-line pt-3">
                    <span className="text-xs font-semibold text-muted">{t("contextHeading")}</span>
                    <ChoiceRadioRow
                      name={`ctx-${item.slug}`}
                      value="InBuild"
                      label={t("contextInBuild")}
                      note={t("contextInBuildNote")}
                      meta={priceMeta(item.contextPrices.inBuild)}
                      selected={option === "InBuild"}
                      onSelect={() => setOption("InBuild")}
                    />
                    {item.contextPrices.withBoard !== undefined ? (
                      <ChoiceRadioRow
                        name={`ctx-${item.slug}`}
                        value="WithBoard"
                        label={t("contextWithBoard")}
                        note={t("contextWithBoardNote")}
                        meta={priceMeta(item.contextPrices.withBoard)}
                        selected={option === "WithBoard"}
                        onSelect={() => setOption("WithBoard")}
                      />
                    ) : null}
                    <ChoiceRadioRow
                      name={`ctx-${item.slug}`}
                      value="Alone"
                      label={t("contextAlone")}
                      note={t("contextAloneNote")}
                      meta={priceMeta(item.contextPrices.alone)}
                      selected={option === "Alone"}
                      onSelect={() => setOption("Alone")}
                    />
                  </div>
                ) : null}

                <div className="flex items-center gap-2 border-t border-line pt-3">
                  <FavouriteButton code={item.slug} modelName={item.name} />
                  <IconButton icon={ShareIcon} label={shared ? t("linkCopied") : t("share")} variant="secondary" onClick={() => void share()} />
                  <span className="text-xs font-bold text-muted" role="status">
                    {shared ? t("linkCopied") : ""}
                  </span>
                </div>
              </div>
            </Ticket>

            <ul className="m-0 grid list-none gap-0 overflow-hidden rounded-md border border-line bg-panel p-0 sm:grid-cols-3">
              {features.map((feature) => (
                <li key={feature.id} className="flex items-center gap-3 border-b border-line px-4 py-3 text-xs font-bold text-fg last:border-b-0 sm:border-b-0 sm:border-e sm:last:border-e-0">
                  <span aria-hidden="true" className="text-blue-text">{feature.icon}</span>
                  {feature.text}
                </li>
              ))}
            </ul>
            <PaymentMarks methods={DEMO_PAYMENT_METHODS} label={t("paymentLabel")} />
          </div>
        </div>
      </div>

      <Tabs<TabKey>
        ariaLabel={t("tabsLabel")}
        value={tab}
        onChange={setTab}
        items={[
          { value: "description", label: t("tabDescription") },
          { value: "specs", label: t("specsTitle") },
          { value: "faq", label: t("faqTitle") }
        ]}
      >
        <div role="tabpanel" className="min-w-0">
          {tab === "description" ? (
            <p className="m-0 max-w-3xl border-s-2 border-blue ps-4 text-sm leading-7 text-muted">{pick(item.summary, locale)}</p>
          ) : null}

          {tab === "specs" ? (
            <div className="overflow-hidden rounded-md border border-line bg-panel">
              <table className="w-full border-collapse text-sm">
                <tbody className="divide-y divide-line">
                  {item.specs.map((spec) => (
                    <tr key={spec.key} className="transition-colors duration-150 hover:bg-panel-raised/60">
                      <th scope="row" className="w-[38%] bg-panel-raised/40 px-4 py-3 text-start text-xs font-semibold text-muted sm:w-[28%]">
                        {pick(spec.label, locale)}
                      </th>
                      <td dir={spec.ltr ? "ltr" : undefined} className={`px-4 py-3 text-start font-bold text-fg ${spec.ltr ? "price-num [unicode-bidi:isolate]" : ""}`}>
                        {typeof spec.value === "string" ? spec.value : pick(spec.value, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {tab === "faq" ? (
            <div className="divide-y divide-line border-y border-line">
              {item.faqs.map((faq, index) => (
                <details key={faq.id} open={index === 0} className="group py-3.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-extrabold text-fg hover:text-blue-text [&::-webkit-details-marker]:hidden">
                    <span>{pick(faq.question, locale)}</span>
                    <span aria-hidden="true" className="shrink-0 text-muted transition-transform duration-150 group-open:rotate-180 group-open:text-blue-text">
                      <ChevronDownIcon size={16} />
                    </span>
                  </summary>
                  <p className="m-0 pt-2.5 text-sm leading-6 text-muted">{pick(faq.answer, locale)}</p>
                </details>
              ))}
            </div>
          ) : null}
        </div>
      </Tabs>

      {related.length > 0 ? (
        <ProductCarousel
          id="product-related"
          title={t("relatedTitle")}
          href={catalogHref(item.categorySlug)}
          viewAllLabel={tc("viewAll")}
          previousLabel={tc("previous")}
          nextLabel={tc("next")}
        >
          {related.map((candidate) => (
            <DemoProductCard key={candidate.slug} item={candidate} productHref={productHref} />
          ))}
        </ProductCarousel>
      ) : null}

      <ProductCarousel id="product-recent" title={tHome("recentTitle")} previousLabel={tc("previous")} nextLabel={tc("next")}>
        {recentlyViewed.map((candidate) => (
          <DemoProductCard key={candidate.slug} item={candidate} productHref={productHref} />
        ))}
      </ProductCarousel>

      {/* Phone: sticky bottom bar with the price and the add action */}
      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t-2 border-line-strong bg-panel px-4 py-2.5 lg:hidden">
        <div className="mx-auto flex max-w-[640px] items-center justify-between gap-3">
          <Price amount={unitPrice * qty} previousAmount={previousUnit ? previousUnit * qty : null} size="md" tone={item.deal ? "deal" : "default"} soldOut={item.soldOut} />
          <div className="flex shrink-0 items-center gap-2">
            {item.soldOut ? (
              <Button variant="secondary" size="sm" onClick={() => ticketRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}>
                {t("notifyJump")}
              </Button>
            ) : (
              <Button variant="primary" size="sm" icon={CartIcon} onClick={addToCart}>
                {tCart("add")}
              </Button>
            )}
            <ButtonLink href={whatsAppHref} external variant="whatsapp" size="md" iconOnly icon={WhatsAppIcon} label={t("whatsAppAsk")} />
          </div>
        </div>
      </div>
    </div>
  );
}
