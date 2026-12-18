import type { Schemas } from "@mas/api-client";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BAR_CONTAINER, cx, HERO_CONTAINER } from "@/components/ds/variants";
import { PromoBanner, type PromoBannerTone } from "@/components/ds/PromoBanner";
import { categoryCatalogHref } from "@/components/site/site-nav-rules";
import { JsonLd } from "@/components/seo/JsonLd";
import { enabledPaymentMethods } from "@/lib/payment-marks-rules";
import { bannerVisual, resolveBannerHref } from "@/features/admin/banners/banner-rules";
import { BrandsRail } from "@/features/home/BrandsRail";
import { CategoryShelf } from "@/features/home/CategoryShelf";
import { FeatureStrip } from "@/features/home/FeatureStrip";
import { HomeFaq } from "@/features/home/HomeFaq";
import { HomeHero, type HeroBannerSlide } from "@/features/home/HomeHero";
import { featureFacts, runningOffers, toOfferProducts, toOfferSlides, toReadyBuildCards } from "@/features/home/home-rules";
import { toItemCard, type CardContext, type ItemCardModel } from "@/features/catalog/item-card-rules";
import { CustomProductSection, ItemRail, OffersRail } from "@/features/home/ItemRails";
import { loadBanners, loadCardsByCodes, loadCategoryRails, loadHomeBuilds, loadOffers } from "@/features/home/load-home";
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
import { loadStorefront, loadStorefrontPreviewLayout, type StorefrontData } from "@/lib/storefront";
import { sectionVisibilityClass, stripBannerGridClass, type CustomizerSection } from "@/lib/storefront-layout";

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

export default async function HomePage({
  params,
  searchParams
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const wantsDraftPreview = query.preview === "draft";
  const cookie = wantsDraftPreview ? ((await headers()).get("cookie") ?? undefined) : undefined;

  const storefrontLoad = loadStorefront();
  const [storefront, previewOverride, faqs, offers, banners, builds, shipping, latest, latestNew, latestUsed, rails] = await Promise.all([
    storefrontLoad,
    wantsDraftPreview ? loadStorefrontPreviewLayout(cookie) : Promise.resolve(null),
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

  const activeLayout = previewOverride?.layout ?? storefront.layout;
  const isDraftPreview = previewOverride?.isDraftPreview ?? false;
  const homepage = activeLayout.homepage;
  const cardOptions = {
    showSpecs: activeLayout.catalog.showSpecsOnCard,
    showBrand: activeLayout.catalog.showBrandOnCard,
    showQuickView: activeLayout.catalog.showQuickView
  };

  // Load items for any visible custom productCollection sections in parallel.
  const customSections = homepage.sections.filter(
    (s) => s.type === "productCollection" && (s.visible || s.mobileVisible)
  );
  const categoryBySlugMap = new Map(storefront.categories.map((c) => [c.slug.toLowerCase(), c]));
  const customItemsEntries = await Promise.all(
    customSections.map(async (section): Promise<[string, Schemas["StoreItemCard"][]]> => {
      if (section.sourceMode === "manual") {
        const cards = await loadCardsByCodes(section.itemCodes);
        return [section.id, cards.slice(0, section.itemLimit)];
      }
      const cond = section.condition === "New" || section.condition === "Used" ? section.condition : undefined;
      if (section.sourceMode === "category" && section.categorySlug) {
        const cat = categoryBySlugMap.get(section.categorySlug.toLowerCase());
        if (cat) return [section.id, await newestItems(section.itemLimit, { categoryId: cat.id, condition: cond })];
      }
      return [section.id, await newestItems(section.itemLimit, { condition: cond })];
    })
  );
  const customItemsById = new Map(customItemsEntries);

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
      ...(b.mobileImageStorageKey ? { mobileImageSrc: mediaUrl(b.mobileImageStorageKey) } : {}),
      focalX: b.focalX,
      focalY: b.focalY,
      mobileFocalX: b.mobileFocalX,
      mobileFocalY: b.mobileFocalY,
      displayMode: b.displayMode === "contain" ? "contain" : "cover",
      overlayStrength: b.overlayStrength === "none" || b.overlayStrength === "strong" ? b.overlayStrength : "auto",
      tone
    };
  };
  const heroBanners = banners.filter((b) => b.placement === "hero").map(mapBanner);
  const sideBanners = banners.filter((b) => b.placement === "side").map(mapBanner);
  const stripBanners = banners.filter((b) => b.placement === "strip").map(mapBanner);
  const sectionBanners = banners.filter((b) => b.placement === "section").map(mapBanner);

  const context: CardContext = {
    tree: storefront.categoryTree,
    brandNames: Object.fromEntries(storefront.brands.map((brand) => [brand.id, brand.name])),
    warrantyEnabled: storefront.warrantyEnabled,
    locale
  };
  const running = runningOffers(offers, new Date());
  const payments = enabledPaymentMethods(storefront.payment);
  const facts = featureFacts(storefront, shipping?.governorates.length ?? 0, payments.length);

  // Pick a real product photo for each category card on "Shop by Category".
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

  const renderSection = (section: CustomizerSection) => {
    const visClass = sectionVisibilityClass(section.visible, section.mobileVisible);
    if (visClass === null) return null;

    if (section.type === "productCollection") {
      const items = customItemsById.get(section.id) ?? [];
      const models = cardsFor(items, context);
      if (models.length === 0) return null;
      const cat = section.categorySlug ? categoryBySlugMap.get(section.categorySlug.toLowerCase()) : undefined;
      const customTitle = locale === "ar"
        ? (section.titleAr || section.titleEn || (cat ? localizedName(cat, locale) : th("latest.title")))
        : (section.titleEn || section.titleAr || (cat ? localizedName(cat, locale) : th("latest.title")));
      const href = section.sourceMode === "category" && cat
        ? categoryCatalogHref(cat.slug)
        : section.condition === "New"
          ? "/products?condition=New"
          : section.condition === "Used"
            ? "/products?condition=Used"
            : "/products";
      const node = (
        <CustomProductSection
          title={customTitle}
          href={href}
          models={models}
          layoutStyle={section.layoutStyle}
          columnsDesktop={section.columnsDesktop}
          columnsMobile={section.columnsMobile}
          cardOptions={cardOptions}
        />
      );
      return visClass ? <div key={section.id} className={visClass}>{node}</div> : <div key={section.id}>{node}</div>;
    }

    let content = null;
    switch (section.id) {
      case "hero":
        content = (
          <HomeHero
            slides={toOfferSlides(running, locale)}
            banners={heroBanners}
            sideBanners={sideBanners}
            layout={homepage.heroLayout}
            mobileLayout={homepage.mobileHeroLayout}
          />
        );
        break;
      case "features":
        content = <FeatureStrip facts={facts} />;
        break;
      case "categories":
        content = <CategoryShelf categories={storefront.categories} categoryImages={categoryImages} />;
        break;
      case "stripBanners":
        content = stripBanners.length > 0 ? (
          <section className={stripBannerGridClass(stripBanners.length, homepage.stripColumnsDesktop, homepage.stripColumnsMobile)}>
            {stripBanners.map((b) => (
              <div key={b.id} className="min-w-0">
                <PromoBanner
                  size="sm"
                  tone={b.tone}
                  title={b.title}
                  {...(b.text ? { text: b.text } : {})}
                  ctaLabel={b.ctaLabel ?? th(b.href === "/builder" ? "hero.builder.cta" : "hero.details")}
                  href={b.href ?? null}
                  {...bannerVisual(b.href, b.imageSrc ?? b.mobileImageSrc)}
                  {...(b.imageSrc ? { imageSrc: b.imageSrc } : {})}
                  {...(b.mobileImageSrc ? { mobileImageSrc: b.mobileImageSrc } : {})}
                  focalX={b.focalX}
                  focalY={b.focalY}
                  mobileFocalX={b.mobileFocalX}
                  mobileFocalY={b.mobileFocalY}
                  displayMode={b.displayMode}
                  overlayStrength={b.overlayStrength}
                  icon="offers"
                  className="h-full"
                />
              </div>
            ))}
          </section>
        ) : null;
        break;
      case "offers":
        content = <OffersRail title={th("offers.title")} viewLabel={th("offers.view")} products={toOfferProducts(running)} />;
        break;
      case "categoryRails":
        content = rails.length > 0 ? (
          <div className="flex flex-col gap-8 md:gap-12">
            {rails.map(({ category, items }, railIndex) => (
              <div key={category.id} className="flex flex-col gap-8">
                <ItemRail title={localizedName(category, locale)} href={categoryCatalogHref(category.slug)} models={cardsFor(items, context)} cardOptions={cardOptions} />
                {sectionBanners[railIndex] ? (
                  <PromoBanner
                    size="md"
                    tone={sectionBanners[railIndex]!.tone}
                    title={sectionBanners[railIndex]!.title}
                    {...(sectionBanners[railIndex]!.text ? { text: sectionBanners[railIndex]!.text } : {})}
                    ctaLabel={sectionBanners[railIndex]!.ctaLabel ?? th("hero.details")}
                    href={sectionBanners[railIndex]!.href ?? null}
                    {...bannerVisual(sectionBanners[railIndex]!.href, sectionBanners[railIndex]!.imageSrc ?? sectionBanners[railIndex]!.mobileImageSrc)}
                    {...(sectionBanners[railIndex]!.imageSrc ? { imageSrc: sectionBanners[railIndex]!.imageSrc } : {})}
                    {...(sectionBanners[railIndex]!.mobileImageSrc ? { mobileImageSrc: sectionBanners[railIndex]!.mobileImageSrc } : {})}
                    focalX={sectionBanners[railIndex]!.focalX}
                    focalY={sectionBanners[railIndex]!.focalY}
                    mobileFocalX={sectionBanners[railIndex]!.mobileFocalX}
                    mobileFocalY={sectionBanners[railIndex]!.mobileFocalY}
                    displayMode={sectionBanners[railIndex]!.displayMode}
                    overlayStrength={sectionBanners[railIndex]!.overlayStrength}
                    icon="offers"
                  />
                ) : null}
              </div>
            ))}
          </div>
        ) : null;
        break;
      case "latest":
        content = <NewArrivals all={cardsFor(latest, context)} fresh={cardsFor(latestNew, context)} used={cardsFor(latestUsed, context)} />;
        break;
      case "readyBuilds":
        content = <ReadyBuilds builds={toReadyBuildCards(builds, locale, READY_BUILDS_COUNT)} showPromo={running.length > 0} />;
        break;
      case "brands":
        content = <BrandsRail brands={storefront.brands} />;
        break;
      case "faq":
        content = <HomeFaq entries={faqs} whatsAppHref={number ? whatsAppUrl(number, fillTemplate(general, {})) : null} />;
        break;
      default:
        return null;
    }

    if (!content) return null;
    return visClass ? <div key={section.id} className={visClass}>{content}</div> : <div key={section.id}>{content}</div>;
  };

  const activeSections = homepage.sections.filter((s) => s.visible || s.mobileVisible);
  const heroFirstSection = activeSections[0]?.id === "hero" ? activeSections[0] : null;
  const restSections = heroFirstSection ? activeSections.slice(1) : activeSections;

  return (
    <>
      <JsonLd data={[organization(storefront, locale, t("description")), websiteJsonLd({ name: BRAND_NAME, alternateName: BRAND_NAME_AR, url: absoluteUrl(localizedPath(locale, "/")) })]} />
      {isDraftPreview ? (
        <div role="status" className="border-b border-warning/40 bg-warning-soft text-center text-small font-semibold text-warning-ink">
          <div className={cx(BAR_CONTAINER, "py-1.5")}>
            {locale === "ar"
              ? "وضع معاينة المسودة — هذه التعديلات غير منشورة للعملاء بعد."
              : "Draft Preview Mode — these layout changes are not published to customers yet."}
          </div>
        </div>
      ) : null}
      {heroFirstSection ? (
        <div className={cx(HERO_CONTAINER, "pt-3 pb-2 sm:pt-4")}>
          {renderSection(heroFirstSection)}
        </div>
      ) : null}
      <div className={cx(BAR_CONTAINER, "flex flex-col gap-8 py-6 md:gap-12 md:py-8")}>
        {restSections.map((s) => renderSection(s))}
      </div>
    </>
  );
}
