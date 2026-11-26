"use client";

import Image from "next/image";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CategoryDirectory } from "@/components/store/CategoryDirectory";
import { PriceTagRow } from "@/components/store/PriceTagRow";
import { Ticket } from "@/components/store/Ticket";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import {
  ArrowEndIcon, CartIcon, ClockIcon, ExternalIcon, FacebookIcon, InstagramIcon, MapPinIcon, PhoneIcon, WhatsAppIcon
} from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { useCart } from "@/features/cart/cart-context";
import { Link } from "@/i18n/navigation";
import {
  DEMO_BRANDS,
  DEMO_BUDGET_BANDS,
  DEMO_BUNDLES,
  DEMO_CATEGORIES,
  DEMO_ITEMS,
  DEMO_READY_BUILDS,
  type DemoBundleTicket,
  type DemoItem,
  type DemoReadyBuild,
  type LocalizedText
} from "./demo-data";

export interface HomeDesignProps {
  productHref: (slug: string) => string;
  catalogHref: (params?: { category?: string; brand?: string; min?: number | null; max?: number | null }) => string;
  storeAddress: string;
  storeHours: string;
  mapUrl: string;
}

function pickLocale(text: LocalizedText, locale: string): string {
  return locale === "ar" ? text.ar : text.en;
}

function sortAvailableFirst(items: readonly DemoItem[]): DemoItem[] {
  return [...items].sort((a, b) => Number(Boolean(a.soldOut)) - Number(Boolean(b.soldOut)));
}

export function HomeDesign({ productHref, catalogHref, storeAddress, storeHours, mapUrl }: HomeDesignProps) {
  const locale = useLocale();
  const t = useTranslations("kitPages.home");
  const tc = useTranslations("common.condition");
  const tCart = useTranslations("cart");
  const cart = useCart();

  const [selectedAddons, setSelectedAddons] = useState<Record<string, boolean>>({
    "bundle-main-tuf:addon-nvme-512": true
  });

  function toggleAddon(bundleId: string, addonId: string) {
    const key = `${bundleId}:${addonId}`;
    setSelectedAddons((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function bundleTotals(bundle: DemoBundleTicket) {
    const extra = bundle.addons.reduce(
      (sum, addon) => sum + (selectedAddons[`${bundle.id}:${addon.id}`] ? addon.price : 0),
      0
    );
    return {
      total: bundle.basePrice + extra,
      previous: bundle.previousPrice ? bundle.previousPrice + extra : null
    };
  }

  function addItemToCart(item: DemoItem) {
    cart.add({
      kind: "Item",
      code: item.slug,
      modelName: item.name,
      condition: item.condition,
      warrantyLabel: null,
      thumbnailStorageKey: null,
      priceOption: "Alone",
      unitPrice: item.price,
      quantity: 1,
      maxQuantity: Math.max(1, item.stockCount)
    });
  }

  function addBundleToCart(bundle: DemoBundleTicket) {
    const { total } = bundleTotals(bundle);
    cart.add({
      kind: "Build",
      code: bundle.id,
      modelName: pickLocale(bundle.title, locale),
      condition: null,
      warrantyLabel: null,
      thumbnailStorageKey: null,
      priceOption: "InBuild",
      unitPrice: total,
      quantity: 1,
      maxQuantity: 3
    });
  }

  function addBuildToCart(build: DemoReadyBuild) {
    cart.add({
      kind: "Build",
      code: build.code,
      modelName: pickLocale(build.title, locale),
      condition: null,
      warrantyLabel: null,
      thumbnailStorageKey: null,
      priceOption: "InBuild",
      unitPrice: build.price,
      quantity: 1,
      maxQuantity: 2
    });
  }

  const featuredBundle = DEMO_BUNDLES[0]!;
  const sideBundles = DEMO_BUNDLES.slice(1);
  const featuredCardDeal = DEMO_ITEMS[0]!; // MSI GeForce RTX 4060 VENTUS 2X BLACK 8GB OC

  const todayArrivals = sortAvailableFirst(DEMO_ITEMS.filter((i) => i.arrivedBucket === "today"));
  const weekArrivals = sortAvailableFirst(DEMO_ITEMS.filter((i) => i.arrivedBucket === "week")).slice(0, 6);

  const featuredTotals = bundleTotals(featuredBundle);

  return (
    <div className="shell flex min-w-0 flex-col gap-12 py-6 md:gap-16 md:py-8">
      {/* 1. DEALS BOARD (Featured Bundle Ticket + Side Column of Smaller Tickets) */}
      <section aria-labelledby="home-deals-heading" className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-2">
            <h1 id="home-deals-heading" className="m-0 type-page-title text-fg">
              {t("dealsTitle")}
            </h1>
            <div className="diagonal-divider w-48" />
          </div>
          <Link
            href={catalogHref()}
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-blue-text decoration-2 underline-offset-4 hover:underline"
          >
            <span>{t("dealsAll")}</span>
            <ArrowEndIcon size={15} />
          </Link>
        </div>

        <div className="grid min-w-0 items-stretch gap-5 lg:grid-cols-[1.28fr_1fr]">
          {/* Main Featured Bundle Ticket */}
          <Ticket
            featured
            title={pickLocale(featuredBundle.title, locale)}
            tag={pickLocale(featuredBundle.tag, locale)}
            parts={featuredBundle.parts.map((part) => ({
              key: part.name,
              name: part.name,
              condition: part.condition
            }))}
            addonsLabel={t("bundleAddons")}
            addons={featuredBundle.addons.map((addon) => ({
              id: addon.id,
              name: pickLocale(addon.name, locale),
              price: addon.price,
              selected: Boolean(selectedAddons[`${featuredBundle.id}:${addon.id}`]),
              onToggle: () => toggleAddon(featuredBundle.id, addon.id)
            }))}
            total={featuredTotals.total}
            previousTotal={featuredTotals.previous}
            totalLabel={t("bundleTotal")}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" icon={CartIcon} onClick={() => addBundleToCart(featuredBundle)}>
                  {tCart("add")}
                </Button>
                <ButtonLink
                  href="https://wa.me/201021784472"
                  external
                  variant="whatsapp"
                  icon={WhatsAppIcon}
                >
                  {t("askWhatsApp")}
                </ButtonLink>
              </div>
            }
          >
            <div className="order-first grid grid-cols-[1.5fr_1fr] gap-2.5 pb-1">
              <div className="photo-frame relative aspect-[4/3] overflow-hidden rounded-sm border border-line">
                <Image
                  src={featuredBundle.photo}
                  alt={pickLocale(featuredBundle.title, locale)}
                  fill
                  priority
                  sizes="(min-width: 1024px) 440px, 65vw"
                  className="object-contain p-2.5"
                />
                {featuredBundle.endsAtLabel ? (
                  <span className="price-num absolute bottom-2 start-2 rounded-[3px] border border-line-strong bg-canvas/95 px-2 py-1 text-[11px] font-extrabold text-cyan-text">
                    {pickLocale(featuredBundle.endsAtLabel, locale)}
                  </span>
                ) : null}
              </div>
              <div className="grid grid-rows-2 gap-2.5">
                {(featuredBundle.secondaryPhotos ?? []).map((src, idx) => (
                  <div key={src} className="photo-frame relative overflow-hidden rounded-sm border border-line">
                    <Image
                      src={src}
                      alt={`${pickLocale(featuredBundle.title, locale)} — ${idx + 2}`}
                      fill
                      sizes="180px"
                      className="object-contain p-2"
                    />
                  </div>
                ))}
              </div>
            </div>
          </Ticket>

          {/* Column of Smaller Tickets */}
          <div className="flex min-w-0 flex-col gap-4">
            {sideBundles.map((bundle) => {
              const totals = bundleTotals(bundle);
              return (
                <Ticket
                  key={bundle.id}
                  title={pickLocale(bundle.title, locale)}
                  tag={pickLocale(bundle.tag, locale)}
                  parts={bundle.parts.map((part) => ({
                    key: part.name,
                    name: part.name,
                    condition: part.condition
                  }))}
                  addonsLabel={t("bundleAddons")}
                  addons={bundle.addons.map((addon) => ({
                    id: addon.id,
                    name: pickLocale(addon.name, locale),
                    price: addon.price,
                    selected: Boolean(selectedAddons[`${bundle.id}:${addon.id}`]),
                    onToggle: () => toggleAddon(bundle.id, addon.id)
                  }))}
                  total={totals.total}
                  previousTotal={totals.previous}
                  actions={
                    <Button variant="primary" size="sm" icon={CartIcon} onClick={() => addBundleToCart(bundle)}>
                      {tCart("add")}
                    </Button>
                  }
                />
              );
            })}

            {/* Single Featured Hardware Deal Ticket */}
            <Ticket
              title={featuredCardDeal.name}
              href={productHref(featuredCardDeal.slug)}
              tag={tc(featuredCardDeal.condition)}
              total={featuredCardDeal.price}
              previousTotal={featuredCardDeal.previousPrice}
              actions={
                <Button variant="primary" size="sm" icon={CartIcon} onClick={() => addItemToCart(featuredCardDeal)}>
                  {tCart("add")}
                </Button>
              }
            >
              <div className="flex items-center gap-3">
                <Link
                  href={productHref(featuredCardDeal.slug)}
                  className="photo-frame relative size-16 shrink-0 overflow-hidden rounded-sm border border-line"
                >
                  <Image src={featuredCardDeal.photos[0]!} alt="" fill sizes="64px" className="object-contain p-1.5" />
                </Link>
                <p className="m-0 line-clamp-2 text-xs leading-5 text-muted">
                  {pickLocale(featuredCardDeal.summary, locale)}
                </p>
              </div>
            </Ticket>
          </div>
        </div>
      </section>

      {/* 2. DATED ARRIVALS FEED ("وصل النهاردة / الأسبوع ده" as PriceTagRows grouped by day) */}
      <section aria-labelledby="home-arrivals-heading" className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h2 id="home-arrivals-heading" className="m-0 type-page-title text-fg">
            {t("arrivalsTitle")}
          </h2>
          <div className="diagonal-divider w-48" />
        </div>

        <div className="grid min-w-0 gap-8 lg:grid-cols-2">
          {/* Today */}
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center justify-between border-b-2 border-blue pb-2.5">
              <b className="text-sm font-extrabold text-fg">{t("arrivalsToday")}</b>
              <span className="price-num text-xs font-extrabold text-cyan-text">
                {t("itemsCount", { count: todayArrivals.length })}
              </span>
            </div>
            <div className="flex flex-col">
              {todayArrivals.map((item) => (
                <PriceTagRow
                  key={item.slug}
                  href={productHref(item.slug)}
                  name={item.name}
                  condition={item.condition}
                  price={item.price}
                  previousPrice={item.previousPrice}
                  deal={item.deal}
                  soldOut={item.soldOut}
                  imageSrc={item.photos[0]}
                  onAdd={item.soldOut ? undefined : () => addItemToCart(item)}
                />
              ))}
            </div>
          </div>

          {/* This Week */}
          <div className="flex min-w-0 flex-col">
            <div className="flex items-center justify-between border-b-2 border-line-strong pb-2.5">
              <b className="text-sm font-extrabold text-fg">{t("arrivalsWeek")}</b>
              <span className="price-num text-xs font-extrabold text-muted">
                {t("itemsCount", { count: weekArrivals.length })}
              </span>
            </div>
            <div className="flex flex-col">
              {weekArrivals.map((item) => (
                <PriceTagRow
                  key={item.slug}
                  href={productHref(item.slug)}
                  name={item.name}
                  condition={item.condition}
                  price={item.price}
                  previousPrice={item.previousPrice}
                  deal={item.deal}
                  soldOut={item.soldOut}
                  imageSrc={item.photos[0]}
                  onAdd={item.soldOut ? undefined : () => addItemToCart(item)}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. SHOP BY BUDGET (Price bands with count + 3 cheapest items each) */}
      <section aria-labelledby="home-budget-heading" className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h2 id="home-budget-heading" className="m-0 type-page-title text-fg">
            {t("budgetTitle")}
          </h2>
          <div className="diagonal-divider w-48" />
        </div>

        <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {DEMO_BUDGET_BANDS.map((band) => {
            const cheapestThree = DEMO_ITEMS.filter(
              (item) =>
                !item.soldOut &&
                (band.min === null || item.price >= band.min) &&
                (band.max === null || item.price <= band.max)
            )
              .sort((a, b) => a.price - b.price)
              .slice(0, 3);

            const bandHref = catalogHref({ min: band.min, max: band.max });

            return (
              <div
                key={band.id}
                className="flex min-w-0 flex-col justify-between rounded-md border-2 border-line bg-panel transition-colors duration-150 hover:border-line-strong"
              >
                <Link
                  href={bandHref}
                  className="flex flex-col gap-1 border-b border-line bg-panel-raised px-4 py-3.5 no-underline transition-colors duration-150 hover:bg-blue-soft"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="price-num whitespace-nowrap text-base font-black text-fg">
                      {pickLocale(band.label, locale)}
                    </span>
                    <span className="shrink-0 text-blue-text">
                      <ArrowEndIcon size={15} />
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-muted">
                      {t("itemsCount", { count: band.availableTotal })}
                    </span>
                    <span className="font-extrabold text-blue-text">{t("budgetBrowse")}</span>
                  </div>
                </Link>

                <div className="flex flex-1 flex-col divide-y divide-line px-3.5 py-1">
                  {cheapestThree.map((item) => (
                    <Link
                      key={item.slug}
                      href={productHref(item.slug)}
                      className="flex items-center gap-2.5 py-2.5 no-underline transition-colors duration-150 hover:text-blue-text"
                    >
                      <span className="photo-frame relative size-11 shrink-0 overflow-hidden rounded-sm border border-line">
                        <Image src={item.photos[0]!} alt="" fill sizes="44px" className="object-contain p-1" />
                      </span>
                      <span dir="ltr" className="line-clamp-1 min-w-0 flex-1 text-start text-xs font-bold text-fg [unicode-bidi:isolate]">
                        {item.name}
                      </span>
                      <Price amount={item.price} size="sm" tone={item.deal ? "deal" : "default"} className="shrink-0" />
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. READY BUILDS AS SPEC SHEETS (Side-by-side comparison columns, cheapest & strongest marked) */}
      <section aria-labelledby="home-builds-heading" className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-2">
            <h2 id="home-builds-heading" className="m-0 type-page-title text-fg">
              {t("buildsTitle")}
            </h2>
            <div className="diagonal-divider w-48" />
          </div>
          <Link
            href="/builds"
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-blue-text decoration-2 underline-offset-4 hover:underline"
          >
            <span>{t("buildsAll")}</span>
            <ArrowEndIcon size={15} />
          </Link>
        </div>

        <div className="grid min-w-0 gap-4 lg:grid-cols-3">
          {DEMO_READY_BUILDS.map((build) => {
            const highlighted = build.badge === "strongest";
            return (
              <article
                key={build.code}
                className={`flex min-w-0 flex-col justify-between rounded-md border-2 bg-panel ${
                  highlighted ? "border-blue" : "border-line-strong"
                }`}
              >
                {/* Spec-Sheet Header */}
                <div className="flex items-start justify-between gap-3 border-b border-line bg-panel-raised p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="relative size-14 shrink-0 overflow-hidden rounded-sm border border-line bg-canvas">
                      <Image src={build.photo} alt="" fill sizes="56px" className="object-cover" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-1">
                      <h3 className="m-0 type-section-title text-fg">{pickLocale(build.title, locale)}</h3>
                      <span className="text-xs font-semibold text-muted">{pickLocale(build.usage, locale)}</span>
                    </div>
                  </div>
                  {build.badge === "cheapest" ? (
                    <Badge tone="primary" className="shrink-0">{t("cheapestBuild")}</Badge>
                  ) : build.badge === "strongest" ? (
                    <Badge tone="deal" className="shrink-0">{t("strongestBuild")}</Badge>
                  ) : null}
                </div>

                {/* Spec Comparison Rows */}
                <dl className="m-0 flex flex-1 flex-col divide-y divide-line px-4 text-xs">
                  {(
                    [
                      { label: t("specCpu"), value: build.cpu },
                      { label: t("specGpu"), value: build.gpu },
                      { label: t("specBoard"), value: build.board },
                      { label: t("specRam"), value: build.ram },
                      { label: t("specStorage"), value: build.storage },
                      { label: t("specPsu"), value: build.psu }
                    ] as const
                  ).map((row) => (
                    <div key={row.label} className="grid grid-cols-[96px_1fr] items-baseline gap-3 py-2.5">
                      <dt className="font-semibold text-muted">{row.label}</dt>
                      <dd dir="ltr" className="m-0 text-start font-bold text-fg [unicode-bidi:isolate]">
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>

                {/* Total & Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-line bg-canvas/40 p-4">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[11px] font-semibold text-muted">{t("specPrice")}</span>
                    <Price
                      amount={build.price}
                      previousAmount={build.previousPrice}
                      size="lg"
                      tone={highlighted ? "deal" : "default"}
                    />
                  </div>
                  <Button
                    variant={highlighted ? "primary" : "secondary"}
                    size="md"
                    icon={CartIcon}
                    onClick={() => addBuildToCart(build)}
                  >
                    {t("addBuild")}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 5. BRANDS STRIP (Clean typographic wordmarks; renders Admin API logo when available) */}
      <section aria-labelledby="home-brands-heading" className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h2 id="home-brands-heading" className="m-0 type-section-title text-fg">
            {t("brandsTitle")}
          </h2>
          <div className="diagonal-divider w-36" />
        </div>

        <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {DEMO_BRANDS.map((brand) => (
            <Link
              key={brand.slug}
              href={catalogHref({ brand: brand.slug })}
              className="group flex h-14 items-center justify-between gap-2 rounded-sm border border-line-strong bg-panel px-3.5 no-underline transition-colors duration-150 hover:border-blue hover:bg-panel-raised"
            >
              {brand.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- Admin API brand logo when configured
                <img src={brand.logoUrl} alt={brand.name} className="h-6 w-auto max-w-[100px] object-contain" />
              ) : (
                <span
                  dir="ltr"
                  className="price-num truncate text-xs font-black tracking-wider text-fg uppercase transition-colors duration-150 group-hover:text-blue-text sm:text-[13px]"
                >
                  {brand.name}
                </span>
              )}
              <span dir="ltr" className="price-num shrink-0 text-[11px] font-bold text-muted">
                {brand.count}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 6. CATEGORY DIRECTORY (Text columns with counts) */}
      <CategoryDirectory
        title={t("directoryTitle")}
        categories={DEMO_CATEGORIES}
        getCategoryHref={(slug) => catalogHref({ category: slug })}
      />

      {/* 7. THE SHOP BAND (Smouha address, hours, WhatsApp, Facebook, Map link + shop-cover.jpg) */}
      <section
        aria-labelledby="home-shop-heading"
        className="overflow-hidden rounded-md border-2 border-line-strong bg-panel"
      >
        <div className="grid items-stretch lg:grid-cols-[1.15fr_0.85fr]">
          <div className="flex flex-col justify-between gap-5 p-5 sm:p-7">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <h2 id="home-shop-heading" className="m-0 type-page-title text-fg">
                  {t("shopTitle")}
                </h2>
                <p className="m-0 max-w-[56ch] text-sm leading-6 text-muted">{t("shopLead")}</p>
              </div>

              <div className="flex flex-col gap-2.5 border-t border-line pt-3 text-sm">
                <div className="flex items-start gap-2.5 text-fg">
                  <span aria-hidden="true" className="mt-1 shrink-0 text-blue-text">
                    <MapPinIcon size={17} />
                  </span>
                  <span className="font-semibold leading-6">{storeAddress}</span>
                </div>
                <div className="flex items-center gap-2.5 text-muted">
                  <span aria-hidden="true" className="shrink-0 text-blue-text">
                    <ClockIcon size={17} />
                  </span>
                  <span className="font-semibold">{storeHours}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <ButtonLink href="https://wa.me/201021784472" external variant="whatsapp" icon={WhatsAppIcon}>
                {t("shopWhatsApp")}
              </ButtonLink>
              <ButtonLink href="tel:+201021784472" external variant="secondary" icon={PhoneIcon}>
                <span dir="ltr" className="price-num">010 2178 4472</span>
              </ButtonLink>
              <ButtonLink href={mapUrl} external variant="secondary" icon={ExternalIcon}>
                {t("shopMap")}
              </ButtonLink>
              <a
                href="https://www.facebook.com/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
                className="inline-flex size-10 items-center justify-center rounded-sm border-2 border-line-strong bg-panel-raised text-fg transition-colors duration-150 hover:border-blue hover:text-blue-text"
              >
                <FacebookIcon size={18} />
              </a>
              <a
                href="https://www.instagram.com/storemohamedali"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="inline-flex size-10 items-center justify-center rounded-sm border-2 border-line-strong bg-panel-raised text-fg transition-colors duration-150 hover:border-blue hover:text-blue-text"
              >
                <InstagramIcon size={18} />
              </a>
            </div>
          </div>

          <div className="relative min-h-[210px] border-t border-line bg-canvas lg:min-h-full lg:border-s lg:border-t-0">
            <Image
              src="/kit-demo/shop-cover.jpg"
              alt={t("shopCoverAlt")}
              fill
              sizes="(min-width: 1024px) 560px, 100vw"
              className="object-cover"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
