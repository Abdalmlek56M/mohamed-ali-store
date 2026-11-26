import type { Schemas } from "@mas/api-client";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { categoryCatalogHref } from "@/components/site/site-nav-rules";
import { JsonLd } from "@/components/seo/JsonLd";
import { enabledPaymentMethods } from "@/components/ui/payment-marks-rules";
import { BrandsRail } from "@/features/home/BrandsRail";
import { BudgetBands } from "@/features/home/BudgetBands";
import { CategoryShelf } from "@/features/home/CategoryShelf";
import { FeatureStrip } from "@/features/home/FeatureStrip";
import { HomeFaq } from "@/features/home/HomeFaq";
import { HomeHero } from "@/features/home/HomeHero";
import { featureFacts, runningOffers, toOfferProducts, toOfferSlides, toReadyBuildCards } from "@/features/home/home-rules";
import { toItemCard, type CardContext, type ItemCardModel } from "@/features/home/item-card-rules";
import { ItemRail, OffersRail } from "@/features/home/ItemRails";
import { loadCategoryRails, loadHomeBuilds, loadOffers } from "@/features/home/load-home";
import { NewArrivals } from "@/features/home/NewArrivals";
import { newestItems } from "@/features/home/newest-items";
import { ReadyBuilds } from "@/features/home/ReadyBuilds";
import { ShopBand } from "@/features/home/ShopBand";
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
  const [storefront, faqs, offers, builds, shipping, latest, latestNew, latestUsed, rails] = await Promise.all([
    storefrontLoad,
    loadGeneralFaqs(FAQ_LIMIT),
    loadOffers(),
    loadHomeBuilds(),
    loadShippingRates(),
    newestItems(ARRIVALS_COUNT),
    newestItems(ARRIVALS_COUNT, { condition: "New" }),
    newestItems(ARRIVALS_COUNT, { condition: "Used" }),
    storefrontLoad.then((store) => loadCategoryRails(store.categories, CATEGORY_RAIL_COUNT, CATEGORY_RAIL_ITEMS))
  ]);
  const number = whatsAppNumber(storefront.contactLinks);
  const general = storefront.whatsAppTemplates.general;
  const [t, th] = await Promise.all([getTranslations("meta"), getTranslations("home")]);

  const context: CardContext = {
    tree: storefront.categoryTree,
    brandNames: Object.fromEntries(storefront.brands.map((brand) => [brand.id, brand.name])),
    warrantyEnabled: storefront.warrantyEnabled
  };
  const running = runningOffers(offers, new Date());
  const payments = enabledPaymentMethods(storefront.payment);
  const facts = featureFacts(storefront, shipping?.governorates.length ?? 0, payments.length);

  return (
    <>
      <JsonLd data={[organization(storefront, locale, t("description")), websiteJsonLd({ name: BRAND_NAME, alternateName: BRAND_NAME_AR, url: absoluteUrl(localizedPath(locale, "/")) })]} />
      <div className={cx(BAR_CONTAINER, "flex flex-col gap-8 py-6 md:gap-12 md:py-8")}>
        <HomeHero slides={toOfferSlides(running, locale)} />
        <FeatureStrip facts={facts} payments={payments} />
        <CategoryShelf categories={storefront.categories} />
        <OffersRail title={th("offers.title")} viewLabel={th("offers.view")} products={toOfferProducts(running)} />
        {rails.map(({ category, items }) => (
          <ItemRail key={category.id} title={localizedName(category, locale)} href={categoryCatalogHref(category.slug)} models={cardsFor(items, context)} />
        ))}
        <NewArrivals all={cardsFor(latest, context)} fresh={cardsFor(latestNew, context)} used={cardsFor(latestUsed, context)} />
        <ReadyBuilds builds={toReadyBuildCards(builds, locale, READY_BUILDS_COUNT)} />
        <BudgetBands />
        <BrandsRail brands={storefront.brands} />
        <HomeFaq entries={faqs} whatsAppHref={number ? whatsAppUrl(number, fillTemplate(general, {})) : null} />
        <ShopBand storefront={storefront} />
      </div>
    </>
  );
}
