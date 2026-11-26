"use client";

import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { shopContacts } from "@/components/layout/shop-contacts";
import { BannerSlider, type BannerSlide } from "@/components/store/BannerSlider";
import { BrandCarousel } from "@/components/store/BrandCarousel";
import { CategoryTile } from "@/components/store/CategoryTile";
import { FeatureStrip } from "@/components/store/FeatureStrip";
import { ProductCard } from "@/components/store/ProductCard";
import { ProductCarousel } from "@/components/store/ProductCarousel";
import { PromoBanner, type BannerTone } from "@/components/store/PromoBanner";
import { SectionHeader } from "@/components/store/SectionHeader";
import { ButtonLink } from "@/components/ui/Button";
import { BoxIcon, CashIcon, ClockIcon, MapPinIcon, PhoneIcon, TruckIcon, WalletIcon, WhatsAppIcon } from "@/components/ui/icons";
import { useCart } from "@/features/cart/cart-context";
import { contactHref } from "@/lib/contact";
import { localizedName } from "@/lib/localized-name";
import type { StorefrontData } from "@/lib/storefront";
import { buildCartLine } from "./demo-cart";
import { DEMO_BRANDS, DEMO_BUDGET_BANDS, DEMO_BUNDLES, DEMO_CATEGORIES, DEMO_ITEMS, DEMO_READY_BUILDS, type DemoItem } from "./demo-data";
import { DemoBundleTicket } from "./DemoBundleTicket";
import { DemoProductCard } from "./DemoProductCard";

export interface HomeDesignProps {
  productHref: (slug: string) => string;
  catalogHref: (params?: { category?: string; brand?: string; min?: number | null; max?: number | null }) => string;
  storefront: StorefrontData & { mapUrl: string };
}

const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 xl:grid-cols-4 wide:grid-cols-5 ultra:grid-cols-6";
const CATEGORY_CAROUSELS = ["gpus", "cpus", "boards", "memory", "storage"] as const;

interface BannerSource<Id extends string> {
  id: Id;
  image: string;
  tone: BannerTone;
  href: string;
}

function sortAvailableFirst(items: readonly DemoItem[]): DemoItem[] {
  return [...items].sort((a, b) => Number(Boolean(a.soldOut)) - Number(Boolean(b.soldOut)));
}

/**
 * Home (`brief.md §4`): hero slider with side banners and four promo banners, feature strip, category tiles, deal tickets,
 * product carousels per category, new arrivals, ready builds with the builder banner, budget bands, brands and the shop band.
 */
export function HomeDesign({ productHref, catalogHref, storefront }: HomeDesignProps) {
  const locale = useLocale();
  const t = useTranslations("kitPages.home");
  const tc = useTranslations("store.carousel");
  const cart = useCart();
  const contacts = shopContacts(storefront);
  const callLink = contacts.phone ?? contacts.whatsApp;

  const heroSources: BannerSource<"builds" | "gpus" | "bundles">[] = [
    { id: "builds", image: "/kit-demo/pc-gaming.jpg", tone: "blue", href: "/builds" },
    { id: "gpus", image: "/kit-demo/gpu-rtx3090-gigabyte.jpg", tone: "ink", href: catalogHref({ category: "gpus" }) },
    { id: "bundles", image: "/kit-demo/cpu-ryzen9-9950x.jpg", tone: "cyan", href: "/#bundles" }
  ];
  const sideSources: BannerSource<"storage" | "power">[] = [
    { id: "storage", image: "/kit-demo/ssd-samsung-980pro.jpg", tone: "panel", href: catalogHref({ category: "storage" }) },
    { id: "power", image: "/kit-demo/psu-modular.jpg", tone: "blue", href: catalogHref({ category: "power" }) }
  ];
  const promoSources: BannerSource<"memory" | "cooling" | "boards" | "sell">[] = [
    { id: "memory", image: "/kit-demo/ram-corsair-ddr4.jpg", tone: "ink", href: catalogHref({ category: "memory" }) },
    { id: "cooling", image: "/kit-demo/cooler-nh-d15.jpg", tone: "cyan", href: catalogHref({ category: "cooling" }) },
    { id: "boards", image: "/kit-demo/mb-asus-b450.jpg", tone: "blue", href: catalogHref({ category: "boards" }) },
    { id: "sell", image: "/kit-demo/pc-interior.jpg", tone: "panel", href: "/services" }
  ];

  const slides: BannerSlide[] = heroSources.map((source) => ({
    id: source.id,
    href: source.href,
    image: source.image,
    tone: source.tone,
    kicker: t(`banners.${source.id}.kicker`),
    title: t(`banners.${source.id}.title`),
    subtitle: t(`banners.${source.id}.subtitle`),
    cta: t(`banners.${source.id}.cta`)
  }));

  const arrivals = sortAvailableFirst(DEMO_ITEMS.filter((item) => item.arrivedBucket === "today")).slice(0, 12);

  const features = (
    [
      { id: "shipping", icon: <TruckIcon size={22} /> },
      { id: "pickup", icon: <BoxIcon size={22} /> },
      { id: "cash", icon: <CashIcon size={22} /> },
      { id: "payment", icon: <WalletIcon size={22} /> }
    ] as const
  ).map((feature) => ({ ...feature, title: t(`features.${feature.id}.title`), text: t(`features.${feature.id}.text`) }));

  return (
    <div className="flex min-w-0 flex-col gap-12 pb-4 md:gap-16">
      {/* 1. Hero: slider + 2 side banners, then 4 promo banners */}
      <section aria-label={t("heroLabel")} className="shell flex flex-col gap-3 pt-4 md:gap-4 md:pt-6">
        <div className="grid gap-3 md:gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <BannerSlider slides={slides} label={t("heroLabel")} previousLabel={tc("previous")} nextLabel={tc("next")} dotLabel={(slide) => tc("slide", { n: slide })} />
          <div className="hidden grid-rows-2 gap-4 lg:grid">
            {sideSources.map((source) => (
              <PromoBanner
                key={source.id}
                size="side"
                href={source.href}
                image={source.image}
                tone={source.tone}
                kicker={t(`banners.${source.id}.kicker`)}
                title={t(`banners.${source.id}.title`)}
                cta={t(`banners.${source.id}.cta`)}
              />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
          {promoSources.map((source) => (
            <PromoBanner
              key={source.id}
              size="tile"
              href={source.href}
              image={source.image}
              tone={source.tone}
              title={t(`banners.${source.id}.title`)}
              cta={t(`banners.${source.id}.cta`)}
            />
          ))}
        </div>
      </section>

      {/* 2. Feature strip */}
      <div className="shell">
        <FeatureStrip items={features} />
      </div>

      {/* 3. Shop by category */}
      <section aria-labelledby="home-categories" className="shell flex flex-col gap-4">
        <SectionHeader id="home-categories" title={t("categoriesTitle")} href={catalogHref()} viewAllLabel={tc("viewAll")} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-7">
          {DEMO_CATEGORIES.map((category) => (
            <CategoryTile
              key={category.slug}
              href={catalogHref({ category: category.slug })}
              name={localizedName(category, locale)}
              slug={category.slug}
              icon={category.icon}
              countLabel={typeof category.availableCount === "number" ? t("itemsCount", { count: category.availableCount }) : undefined}
            />
          ))}
        </div>
      </section>

      {/* 4. Deals and bundles as tickets */}
      <section id="deals" aria-labelledby="bundles" className="scroll-mt-16 border-y border-line bg-panel py-10 md:py-12">
        <div className="shell">
          <ProductCarousel
            id="bundles"
            title={t("dealsTitle")}
            href={catalogHref()}
            viewAllLabel={tc("viewAll")}
            previousLabel={tc("previous")}
            nextLabel={tc("next")}
            itemClassName="w-[88%] sm:w-[calc((100%-0.75rem)/2)] md:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)]"
          >
            {DEMO_BUNDLES.map((bundle) => (
              <DemoBundleTicket key={bundle.id} bundle={bundle} />
            ))}
          </ProductCarousel>
        </div>
      </section>

      {/* 5. Product carousels per category */}
      {CATEGORY_CAROUSELS.map((slug) => {
        const category = DEMO_CATEGORIES.find((node) => node.slug === slug);
        const items = sortAvailableFirst(DEMO_ITEMS.filter((item) => item.categorySlug === slug));
        if (!category || items.length === 0) return null;
        return (
          <div key={slug} className="shell">
            <ProductCarousel
              id={`home-${slug}`}
              title={localizedName(category, locale)}
              href={catalogHref({ category: slug })}
              viewAllLabel={tc("viewAll")}
              previousLabel={tc("previous")}
              nextLabel={tc("next")}
            >
              {items.map((item) => (
                <DemoProductCard key={item.slug} item={item} productHref={productHref} />
              ))}
            </ProductCarousel>
          </div>
        );
      })}

      {/* 6. New arrivals */}
      <section aria-labelledby="home-arrivals" className="shell flex flex-col gap-4">
        <SectionHeader id="home-arrivals" title={t("arrivalsTitle")} href={catalogHref()} viewAllLabel={tc("viewAll")} />
        <div className={`${GRID} wide:[&>*:nth-child(n+11)]:hidden ultra:[&>*:nth-child(n+11)]:block`}>
          {arrivals.map((item) => (
            <DemoProductCard key={item.slug} item={item} productHref={productHref} />
          ))}
        </div>
      </section>

      {/* 7. Ready builds + builder banner */}
      <section className="shell flex flex-col gap-6">
        <ProductCarousel
          id="home-builds"
          title={t("buildsTitle")}
          href="/builds"
          viewAllLabel={tc("viewAll")}
          previousLabel={tc("previous")}
          nextLabel={tc("next")}
        >
          {DEMO_READY_BUILDS.map((build) => {
            const title = locale === "ar" ? build.title.ar : build.title.en;
            return (
              <ProductCard
                key={build.code}
                href={`/builds/${build.code}`}
                code={build.code}
                name={title}
                brand={locale === "ar" ? build.usage.ar : build.usage.en}
                specLine={`${build.cpu} · ${build.gpu}`}
                price={build.price}
                previousPrice={build.previousPrice}
                imageSrc={build.photo}
                onAdd={() => cart.add(buildCartLine(build.code, title, build.price, 2))}
              />
            );
          })}
        </ProductCarousel>
        <PromoBanner
          size="side"
          href="/builder"
          image="/kit-demo/pc-interior.jpg"
          tone="blue"
          kicker={t("builderBanner.kicker")}
          title={t("builderBanner.title")}
          subtitle={t("builderBanner.subtitle")}
          cta={t("builderBanner.cta")}
          className="min-h-[190px] md:min-h-[220px]"
        />
      </section>

      {/* 8. Shop by budget */}
      <section aria-labelledby="home-budget" className="shell flex flex-col gap-4">
        <SectionHeader id="home-budget" title={t("budgetTitle")} />
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 md:gap-4 lg:grid-cols-4">
          {DEMO_BUDGET_BANDS.map((band, index) => (
            <li key={band.id} className="min-w-0">
              <a
                href={catalogHref({ min: band.min, max: band.max })}
                data-tone={index % 2 === 0 ? "blue" : "panel"}
                className="banner-art flex h-full min-h-[8.5rem] flex-col justify-between gap-4 rounded-md border border-line-strong p-4 no-underline transition-colors duration-150 hover:border-blue md:p-5"
              >
                <span className="price-num block text-lg font-black leading-tight text-white md:text-2xl">{locale === "ar" ? band.label.ar : band.label.en}</span>
                <span className="flex items-center justify-between gap-2 text-xs font-bold text-[#86dcff]">
                  <span>{t("itemsCount", { count: band.availableTotal })}</span>
                  <span>{t("budgetBrowse")}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {/* 9. Brands */}
      <div className="shell">
        <BrandCarousel
          id="home-brands"
          title={t("brandsTitle")}
          brands={DEMO_BRANDS.map((brand) => ({ slug: brand.slug, name: brand.name, href: catalogHref({ brand: brand.slug }), logoUrl: brand.logoUrl }))}
          previousLabel={tc("previous")}
          nextLabel={tc("next")}
        />
      </div>

      {/* 10. The shop */}
      <section aria-labelledby="home-shop" className="border-y border-line bg-panel">
        <div className="shell grid items-center gap-8 py-10 md:py-12 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <h2 id="home-shop" className="m-0 type-page-title text-fg">
              {t("shopTitle")}
            </h2>
            <p className="m-0 max-w-xl text-sm leading-7 text-muted">{t("shopLead")}</p>
            <ul className="m-0 flex list-none flex-col gap-3 p-0 text-sm">
              {contacts.address ? (
                <li className="flex items-start gap-2.5">
                  <span aria-hidden="true" className="mt-0.5 text-blue-text"><MapPinIcon size={16} /></span>
                  <span className="min-w-0 flex-1 leading-6 text-fg">{contacts.address}</span>
                </li>
              ) : null}
              {contacts.hours ? (
                <li className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="text-blue-text"><ClockIcon size={16} /></span>
                  <span className="text-fg">{contacts.hours}</span>
                </li>
              ) : null}
            </ul>
            <div className="flex flex-wrap items-center gap-2.5">
              {contacts.whatsApp ? (
                <ButtonLink href={contactHref(contacts.whatsApp)} external variant="whatsapp" icon={WhatsAppIcon}>
                  {t("shopWhatsApp")}
                </ButtonLink>
              ) : null}
              {callLink ? (
                <ButtonLink href={`tel:+${callLink.value.replace(/\D/g, "")}`} variant="secondary" icon={PhoneIcon}>
                  {t("shopCall")}
                </ButtonLink>
              ) : null}
              {contacts.mapHref ? (
                <ButtonLink href={contacts.mapHref} external variant="secondary" icon={MapPinIcon}>
                  {t("shopMap")}
                </ButtonLink>
              ) : null}
            </div>
          </div>
          <div className="relative aspect-[16/9] w-full overflow-hidden rounded-md border border-line-strong">
            <Image src="/kit-demo/shop-cover.jpg" alt={t("shopCoverAlt")} fill sizes="(min-width: 1024px) 45vw, 100vw" className="object-cover" />
          </div>
        </div>
      </section>
    </div>
  );
}
