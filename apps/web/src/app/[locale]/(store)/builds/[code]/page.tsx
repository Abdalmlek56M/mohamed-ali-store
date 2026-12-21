import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Badge } from "@/components/ds/Badge";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { ProductRail } from "@/components/ds/ProductRail";
import { StockLine } from "@/components/ds/StockLine";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { isCustomerWarrantyVisible } from "@/lib/warranty-visibility-rules";
import { JsonLd } from "@/components/seo/JsonLd";
import { loadSlots } from "@/features/builder/load-slots";
import { localizeSlots } from "@/features/builder/slot-names";
import { BuildCard } from "@/features/builds/BuildCard";
import { BuildDetails } from "@/features/builds/BuildDetails";
import { BuildPurchaseBox } from "@/features/builds/BuildPurchaseBox";
import { buildTitle } from "@/features/builds/build-view";
import { buildCondition } from "@/features/builds/builds-list-rules";
import { loadBuild, loadBuilds } from "@/features/builds/load-builds";
import { pickRelatedBuilds } from "@/features/builds/related-builds";
import { EMPTY_BUILDS_STATE } from "@/features/builds/build-query";
import { loadShippingRates } from "@/features/checkout/load-shipping-rates";
import { featureFacts } from "@/features/home/home-rules";
import { ProductGallery } from "@/features/product/ProductGallery";
import { BuildIllustration } from "@/features/builds/BuildIllustration";
import { ProductIconActions } from "@/features/product/ProductIconActions";
import { PurchaseFeatures } from "@/features/product/PurchaseFeatures";
import { productStock } from "@/features/product/product-rules";
import { routing } from "@/i18n/routing";
import { siteUrl, whatsAppNumber } from "@/lib/contact";
import { mediaUrl } from "@/lib/media";
import { openGraphBase, organizationId, pageSeo } from "@/lib/seo/page-seo";
import { breadcrumbJsonLd, productJsonLd } from "@/lib/seo/structured-data";
import { absoluteUrl, localizedPath } from "@/lib/seo/urls";
import { loadStorefront } from "@/lib/storefront";
import { parseUsage } from "@/lib/usage";

interface Props {
  params: Promise<{ locale: string; code: string }>;
}

/** `next/image` sizes of a related build card (the rail slide is 288 to 320 px wide). */
const RAIL_SIZES = "(min-width: 640px) 320px, 288px";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, code } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  setRequestLocale(locale);
  const build = await loadBuild(code);
  if (!build) return {};
  const title = buildTitle(build, locale);
  const path = `/builds/${build.code}`;
  const photo = build.photos[0];
  return {
    title,
    ...(await pageSeo(locale, path)),
    openGraph: { ...openGraphBase(locale), title, url: localizedPath(locale, path), ...(photo ? { images: [{ url: mediaUrl(photo.storageKey), alt: title }] } : {}) }
  };
}

export default async function BuildPage({ params }: Props) {
  const { locale, code } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const build = await loadBuild(code);
  if (!build) notFound();
  const [t, td, tu] = await Promise.all([getTranslations("build"), getTranslations("ds"), getTranslations("usage")]);
  const [storefront, allBuilds, rawSlots, shipping] = await Promise.all([loadStorefront(), loadBuilds(EMPTY_BUILDS_STATE), loadSlots(), loadShippingRates()]);
  const slots = rawSlots ? localizeSlots(rawSlots, storefront.categoryTree, locale).map((entry, index) => ({ ...entry, categoryIds: rawSlots[index]?.categoryIds ?? [] })) : [];
  const usage = parseUsage(build.usage);
  const title = buildTitle(build, locale);
  const condition = buildCondition(build.units);
  const stock = productStock(build.copies, condition);
  const warrantyVisible = isCustomerWarrantyVisible(storefront.warrantyEnabled);
  const related = pickRelatedBuilds(build.code, build.usage, allBuilds ?? []);
  const path = `/builds/${build.code}`;
  const url = absoluteUrl(localizedPath(locale, path));
  const structuredData = [
    productJsonLd({
      name: title, url, images: build.photos.map((photo) => absoluteUrl(mediaUrl(photo.storageKey))), price: build.salePrice,
      available: build.copies > 0, sku: build.code, organizationId: organizationId(),
      returnPolicyUrl: absoluteUrl(localizedPath(locale, "/policies/returns"))
    }),
    breadcrumbJsonLd([
      { name: t("home"), url: absoluteUrl(localizedPath(locale, "/")) },
      { name: t("builds"), url: absoluteUrl(localizedPath(locale, "/builds")) },
      { name: title }
    ])
  ];

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-8 pt-4 pb-24 md:gap-12 md:pt-6 md:pb-12")}>
      <JsonLd data={structuredData} />
      <Breadcrumbs items={[{ label: t("home"), href: "/" }, { label: t("builds"), href: "/builds" }, { label: title }]} />

      <div className="grid items-start gap-6 md:grid-cols-2 lg:grid-cols-[11fr_9fr] lg:gap-10">
        {build.photos.length > 0 ? <ProductGallery photos={build.photos} alt={title} /> : (
          <a href="#build-parts" className="group overflow-hidden rounded-2xl border border-border bg-surface focus-visible:outline-2 focus-visible:outline-focus">
            <BuildIllustration className="h-36 md:h-72 lg:h-96" />
            <span className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-small font-bold text-link group-hover:bg-primary-soft">
              {t("parts.title")}
              <span className="rounded-full bg-primary-soft px-3 py-1 tabular-nums">{td("bundleParts", { count: build.units.length })}</span>
            </span>
          </a>
        )}
        <div className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-24">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-2">
              {usage ? <span className="text-overline uppercase text-text-3">{tu(usage)}</span> : null}
              <h1 dir="auto" className="font-display text-h2 text-text md:text-h1">
                <bdi>{title}</bdi>
              </h1>
            </div>
            <ProductIconActions code={build.code} name={title} url={url} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={condition === "New" ? "brand" : "neutral"}>{condition === "New" ? td("new") : td("used")}</Badge>
            <StockLine status={stock.status} count={stock.count} />
          </div>
          <BuildPurchaseBox
            build={build}
            warrantyVisible={warrantyVisible}
            whatsApp={{ number: whatsAppNumber(storefront.contactLinks), template: storefront.whatsAppTemplates.build }}
            pageUrl={siteUrl(storefront.domain, path)}
          />
          <PurchaseFeatures facts={featureFacts(storefront, shipping?.governorates.length ?? 0, 0)} />
        </div>
      </div>

      <BuildDetails build={build} locale={locale} slots={slots} warrantyVisible={warrantyVisible} />

      {related.length > 0 ? (
        <ProductRail
          title={t("relatedTitle")}
          href="/builds"
          itemClassName="w-72 sm:w-80"
          items={related.map((entry) => (
            <BuildCard key={entry.code} build={entry} warrantyVisible={warrantyVisible} sizes={RAIL_SIZES} className="h-full" />
          ))}
        />
      ) : null}
    </div>
  );
}
