import type { Schemas } from "@mas/api-client";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BAR_CONTAINER, cx, HERO_CONTAINER } from "@/components/ds/variants";
import { PromoBanner, type PromoBannerTone } from "@/components/ds/PromoBanner";
import { categoryCatalogHref } from "@/components/site/site-nav-rules";
import { JsonLd } from "@/components/seo/JsonLd";
import { enabledPaymentMethods } from "@/lib/payment-marks-rules";
import { resolveBannerHref } from "@/features/admin/banners/banner-rules";
import { BrandsRail } from "@/features/home/BrandsRail";
import { CategoryShelf } from "@/features/home/CategoryShelf";
import { FeatureStrip } from "@/features/home/FeatureStrip";
import { HomeFaq } from "@/features/home/HomeFaq";
import { HomeHero, type HeroBannerSlide } from "@/features/home/HomeHero";
import { featureFacts, runningOffers, toOfferProducts, toOfferSlides, toReadyBuildCards } from "@/features/home/home-rules";
import { toItemCard, type CardContext, type ItemCardModel } from "@/features/catalog/item-card-rules";
import { ItemRail, OffersRail } from "@/features/home/ItemRails";
import { loadBanners, loadCategoryRails, loadHomeBuilds, loadOffers } from "@/features/home/load-home";
import { mediaUrl } from "@/lib/media";
import { NewArrivals } from "@/features/home/NewArrivals";
import { newestItems } from "@/features/home/newest-items";
import { ReadyBuilds } from "@/features/home/ReadyBuilds";
import { loadShippingRates } from "@/features/checkout/load-shipping-rates";
import { routing } from "@/i18n/routing";
import { fillTemplate, findLink, Platform, SOCIAL_PLATFORMS, whatsAppNumber, whatsAppUrl } from "@/lib/contact";
import { loadGeneralFaqs } from "@/lib/faqs";
import { localizedName } from "@/lib/localized-name";
import { organizationId, pageSeo } from "@/lib/seo/page-seo";
import { BRAND_NAME, BRAND_NAME_AR } from "@/lib/seo/brand";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo/structured-data";
import { absoluteUrl, localizedPath } from "@/lib/seo/urls";
import { loadStorefront, type StorefrontData } from "@/lib/storefront";

const FAQ_LIMIT = 5;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  return pageSeo(locale, "/");
}

/** The store as an online business serving all governorates (no street address: service area only). */
function organization(storefront: StorefrontData, locale: string, description: string) {
  const phone = findLink(storefront.contactLinks, Platform.Phone) ?? findLink(storefront.contactLinks, Platform.WhatsApp);
  const social: readonly string[] = SOCIAL_PLATFORMS.filter((platform) => platform !== Platform.WhatsApp);
  return organizationJsonLd({
    id: organizationId(),
    name: BRAND_NAME,
    alternateName: BRAND_NAME_AR,
    url: absoluteUrl(localizedPath(locale, "/")),
    logo: absoluteUrl("/icon.svg"),
    description,
    email: storefront.email,
    telephone: phone ? `+${phone.value.replace(/\D/g, "")}` : null,
    sameAs: storefront.contactLinks.filter((link) => social.includes(link.platform) && /^https?:\/\//.test(link.value)).map((link) => link.value)
  });
}

const ARRIVALS_COUNT = 10;
const CATEGORY_RAIL_COUNT = 4;
const CATEGORY_RAIL_ITEMS = 12;
const READY_BUILDS_COUNT = 8;

/** Cards for the items that can be shown (an item with an unknown condition has none). */
function cardsFor(items: Schemas["StoreItemCard"][], context: CardContext): ItemCardModel[] {
  return items.flatMap((item) => toItemCard(item, context) ?? []);
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const storefrontLoad = loadStorefront();
  const [storefront, faqs, offers, banners, builds, shipping, latest, latestNew, latestUsed, rails] = await Promise.all([
    storefrontLoad,
    loadGeneralFaqs(FAQ_LIMIT),
    loadOffers(),
    loadBanners(),
    loadHomeBuilds(),
    loadShippingRates(),
    newestItems(ARRIVALS_COUNT),
    newestItems(ARRIVALS_COUNT, { condition: "New" }),
    newestItems(ARRIVALS_COUNT, { condition: "Used" }),
    storefrontLoad.then((store) => {
      const slugs = store.featuredCategorySlugs;
      if (slugs.length > 0) {
        const bySlug = new Map(store.categories.map((c) => [c.slug.toLowerCase(), c]));
        const ordered = slugs.map((s) => bySlug.get(s.toLowerCase())).filter((c): c is (typeof store.categories)[number] => Boolean(c));
        if (ordered.length > 0) return loadCategoryRails(ordered, ordered.length, CATEGORY_RAIL_ITEMS);
      }
      return loadCategoryRails(store.categories, CATEGORY_RAIL_COUNT, CATEGORY_RAIL_ITEMS);
    })
  ]);
  const number = whatsAppNumber(storefront.contactLinks);
  const general = storefront.whatsAppTemplates.general;
  const [t, th] = await Promise.all([getTranslations("meta"), getTranslations("home")]);

  const mapBanner = (b: Schemas["StoreBannerView"]): HeroBannerSlide => {
    const title = locale === "ar" ? b.titleAr : b.titleEn;
    const text = locale === "ar" ? (b.subtitleAr ?? b.subtitleEn) : (b.subtitleEn ?? b.subtitleAr);
    const ctaLabel = locale === "ar" ? (b.ctaLabelAr ?? b.ctaLabelEn) : (b.ctaLabelEn ?? b.ctaLabelAr);
    const href = resolveBannerHref(b.linkType, b.linkTarget);
    const tone: PromoBannerTone = b.tone === "brand" ? "brand" : b.tone === "light" ? "light" : "navy";
    return {
      id: b.id,
      title,
      ...(text ? { text } : {}),
      ...(ctaLabel ? { ctaLabel } : {}),
      ...(href ? { href } : {}),
      ...(b.imageStorageKey ? { imageSrc: mediaUrl(b.imageStorageKey) } : {}),
      tone
    };
  };
  const heroBanners = banners.filter((b) => b.placement !== "strip").map(mapBanner);
  const stripBanners = banners.filter((b) => b.placement === "strip").map(mapBanner);

  const context: CardContext = {
    tree: storefront.categoryTree,
    brandNames: Object.fromEntries(storefront.brands.map((brand) => [brand.id, brand.name])),
    warrantyEnabled: storefront.warrantyEnabled,
    locale
  };
  const running = runningOffers(offers, new Date());
  const payments = enabledPaymentMethods(storefront.payment);
  const facts = featureFacts(storefront, shipping?.governorates.length ?? 0, payments.length);

  // Pick a real product photo for each category card on "Shop by Category" (Al-Betar visual showcase style).
  const categoryImages: Record<string, string> = {};
  for (const rail of rails) {
    const firstPhoto = rail.items.find((it) => it.thumbnailStorageKey)?.thumbnailStorageKey;
    if (firstPhoto && !categoryImages[rail.category.id]) categoryImages[rail.category.id] = mediaUrl(firstPhoto);
  }
  for (const item of latest) {
    if (item.categoryId && item.thumbnailStorageKey && !categoryImages[item.categoryId]) {
      categoryImages[item.categoryId] = mediaUrl(item.thumbnailStorageKey);
    }
  }

  const sectionNode = (key: string) => {
    switch (key) {
      case "hero":
        return <HomeHero key="hero" slides={toOfferSlides(running, locale)} banners={heroBanners} layout={storefront.heroLayout} />;
      case "features":
        return <FeatureStrip key="features" facts={facts} />;
      case "categories":
        return <CategoryShelf key="categories" categories={storefront.categories} categoryImages={categoryImages} />;
      case "stripBanners":
        return stripBanners.length > 0 ? (
          <section
            key="stripBanners"
            className={cx(
              "grid gap-4",
              stripBanners.length === 1
                ? "grid-cols-1"
                : stripBanners.length === 2
                  ? "md:grid-cols-2"
                  : "md:grid-cols-4"
            )}
          >
            {stripBanners.map((b, idx) => (
              <div
                key={b.id}
                className={cx(
                  stripBanners.length >= 3 && idx < 3 && "md:col-span-2",
                  stripBanners.length >= 3 && idx >= 3 && "md:col-span-1"
                )}
              >
                <PromoBanner
                  size="sm"
                  tone={b.tone}
                  title={b.title}
                  {...(b.text ? { text: b.text } : {})}
                  ctaLabel={b.ctaLabel ?? th("hero.viewOffer")}
                  href={b.href ?? "/products"}
                  {...(b.imageSrc ? { imageSrc: b.imageSrc } : {})}
                  icon="offers"
                />
              </div>
            ))}
          </section>
        ) : null;
      case "offers":
        return <OffersRail key="offers" title={th("offers.title")} viewLabel={th("offers.view")} products={toOfferProducts(running)} />;
      case "categoryRails":
        return rails.length > 0 ? (
          <div key="categoryRails" className="flex flex-col gap-8 md:gap-12">
            {rails.map(({ category, items }) => (
              <ItemRail key={category.id} title={localizedName(category, locale)} href={categoryCatalogHref(category.slug)} models={cardsFor(items, context)} />
            ))}
          </div>
        ) : null;
      case "latest":
        return <NewArrivals key="latest" all={cardsFor(latest, context)} fresh={cardsFor(latestNew, context)} used={cardsFor(latestUsed, context)} />;
      case "readyBuilds":
        return <ReadyBuilds key="readyBuilds" builds={toReadyBuildCards(builds, locale, READY_BUILDS_COUNT)} showPromo={running.length > 0} />;
      case "brands":
        return <BrandsRail key="brands" brands={storefront.brands} />;
      case "faq":
        return <HomeFaq key="faq" entries={faqs} whatsAppHref={number ? whatsAppUrl(number, fillTemplate(general, {})) : null} />;
      default:
        return null;
    }
  };

  const visibleSections = storefront.homepageSections.filter((s) => s.visible);
  const heroFirst = visibleSections[0]?.key === "hero";
  const restSections = heroFirst ? visibleSections.slice(1) : visibleSections;

  return (
    <>
      <JsonLd data={[organization(storefront, locale, t("description")), websiteJsonLd({ name: BRAND_NAME, alternateName: BRAND_NAME_AR, url: absoluteUrl(localizedPath(locale, "/")) })]} />
      {heroFirst ? (
        <div className={cx(HERO_CONTAINER, "pt-3 pb-2 sm:pt-4")}>
          {sectionNode("hero")}
        </div>
      ) : null}
      <div className={cx(BAR_CONTAINER, "flex flex-col gap-8 py-6 md:gap-12 md:py-8")}>
        {restSections.map((s) => sectionNode(s.key))}
      </div>
    </>
  );
}
