import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Badge } from "@/components/ds/Badge";
import { Accordion } from "@/components/ds/Accordion";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { StockLine } from "@/components/ds/StockLine";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { categoryCatalogHref as categoryHref } from "@/components/site/site-nav-rules";
import { BrandMark } from "@/features/catalog/BrandMark";
import { toItemCard, type CardContext } from "@/features/catalog/item-card-rules";
import { loadShippingRates } from "@/features/checkout/load-shipping-rates";
import { brandHref, featureFacts } from "@/features/home/home-rules";
import { metaDescription, productDescription } from "@/features/product/description";
import { ProductDescription } from "@/features/product/ProductDescription";
import { ProductDetails, type DetailsSection } from "@/features/product/ProductDetails";
import { ProductGallery } from "@/features/product/ProductGallery";
import { KeySpecs } from "@/features/product/KeySpecs";
import { ProductIconActions } from "@/features/product/ProductIconActions";
import { ProductItemRail } from "@/features/product/ProductItemRail";
import { PurchaseBox } from "@/features/product/PurchaseBox";
import { PurchaseFeatures } from "@/features/product/PurchaseFeatures";
import { comparisonAttributes, comparisonData } from "@/features/product/comparison-rules";
import { loadRelatedItems } from "@/features/product/load-related-items";
import { productStock } from "@/features/product/product-rules";
import { SpecTable } from "@/features/product/SpecTable";
import { loadItem } from "@/features/product/load-item";
import { soldOutAlternatives } from "@/features/product/related-items";
import { cardSpecs, specRows } from "@/features/product/spec-rows";
import { JsonLd } from "@/components/seo/JsonLd";
import { Link, permanentRedirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { categoryPath, effectivePriceLabels, effectiveSpecs } from "@/lib/categories";
import { localizedName } from "@/lib/localized-name";
import { parseCondition } from "@/lib/condition";
import { siteUrl, whatsAppNumber } from "@/lib/contact";
import { mediaUrl } from "@/lib/media";
import { openGraphBase, organizationId, pageSeo } from "@/lib/seo/page-seo";
import { breadcrumbJsonLd, productJsonLd } from "@/lib/seo/structured-data";
import { absoluteUrl, localizedPath, productPath } from "@/lib/seo/urls";
import { loadItemFaqs } from "@/lib/faqs";
import { loadStorefront } from "@/lib/storefront";

interface Props {
  params: Promise<{ locale: string; slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  setRequestLocale(locale);
  const item = await loadItem(slug);
  if (!item) return {};
  const t = await getTranslations({ locale, namespace: "common.condition" });
  const condition = parseCondition(item.condition);
  const title = condition ? `${item.modelName} — ${t(condition)}` : item.modelName;
  const photo = item.photos[0];
  const text = productDescription(item, locale);
  // Without the owner's text the page keeps the site's own description.
  const described = text ? { description: metaDescription(text) } : {};
  return {
    title,
    ...described,
    ...(await pageSeo(locale, productPath(item.slug))),
    openGraph: { ...openGraphBase(locale), ...described, title, url: localizedPath(locale, productPath(item.slug)), ...(photo ? { images: [{ url: mediaUrl(photo.storageKey), alt: item.modelName }] } : {}) }
  };
}

export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const item = await loadItem(slug);
  const condition = parseCondition(item?.condition);
  if (!item || !condition) notFound();
  // Upper case, an MA code or a slug from before a rename in the URL: send it to the one canonical address.
  if (slug !== item.slug) permanentRedirect({ href: productPath(item.slug), locale });

  const [t, td] = await Promise.all([getTranslations("product"), getTranslations("ds")]);
  const [storefront, shipping] = await Promise.all([loadStorefront(), loadShippingRates()]);
  const trail = item.categoryId ? categoryPath(storefront.categoryTree, item.categoryId) : [];
  const [faqs, related] = await Promise.all([
    loadItemFaqs(item.code),
    loadRelatedItems({ code: item.code, categoryId: item.categoryId }, trail, storefront.showSoldOut)
  ]);
  const moreHref = trail.at(-1) ? categoryHref(trail.at(-1)!.slug) : "/products";
  const defs = item.categoryId ? effectiveSpecs(storefront.categoryTree, item.categoryId, locale) : [];
  const brand = item.brandId ? storefront.brands.find((entry) => entry.id === item.brandId) : undefined;
  const soldOut = item.available <= 0;
  const url = absoluteUrl(localizedPath(locale, productPath(item.slug)));
  const description = productDescription(item, locale);
  const rows = specRows(item.specs, defs, { yes: t("specValue.yes"), no: t("specValue.no") }, locale);
  const keySpecs = cardSpecs(item.specs, defs, 4, locale);
  const stock = productStock(item.available, condition);
  const comparison = comparisonData(item, trail.at(-1)?.slug, brand?.name);
  const context: CardContext = {
    tree: storefront.categoryTree,
    brandNames: Object.fromEntries(storefront.brands.map((entry) => [entry.id, entry.name])),
    warrantyEnabled: storefront.warrantyEnabled,
    locale
  };
  const cards = (items: typeof related) => items.flatMap((entry) => toItemCard(entry, context) ?? []);
  const structuredData = [
    productJsonLd({
      name: item.modelName, url, images: item.photos.map((photo) => absoluteUrl(mediaUrl(photo.storageKey))),
      price: comparison.standalone?.price ?? null,
      available: !soldOut, condition, sku: item.code, category: trail.at(-1) ? localizedName(trail.at(-1)!, locale) : undefined, brand: brand?.name,
      description: description ? metaDescription(description, 5000) : undefined,
      organizationId: organizationId(), returnPolicyUrl: absoluteUrl(localizedPath(locale, "/policies/returns"))
    }),
    breadcrumbJsonLd([
      { name: t("home"), url: absoluteUrl(localizedPath(locale, "/")) },
      ...trail.map((node) => ({ name: localizedName(node, locale), url: absoluteUrl(localizedPath(locale, `/products?category=${encodeURIComponent(node.slug)}`)) })),
      { name: item.modelName }
    ])
  ];

  const sections: DetailsSection[] = [
    ...(description ? [{ id: "description", label: t("description"), content: <ProductDescription text={description} /> }] : []),
    ...(rows.length > 0 ? [{ id: "specs", label: t("specs"), content: <SpecTable rows={rows} /> }] : []),
    ...(faqs.length > 0
      ? [{
          id: "questions",
          label: t("questions"),
          content: (
            <Accordion
              className="max-w-3xl"
              items={faqs.map((faq) => ({ id: faq.id, title: faq.question, content: <p className="whitespace-pre-line text-body text-text-2">{faq.answer}</p> }))}
            />
          )
        }]
      : [])
  ];

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-8 pt-4 pb-24 md:gap-12 md:pt-6 md:pb-12")}>
      <JsonLd data={structuredData} />
      <Breadcrumbs
        items={[
          { label: t("home"), href: "/" },
          ...trail.map((node) => ({ label: localizedName(node, locale), href: `/products?category=${encodeURIComponent(node.slug)}` })),
          { label: item.modelName }
        ]}
      />

      <div
        className="product-page grid items-start gap-6 lg:grid-cols-12 lg:gap-8"
        data-mas-product-id={item.slug}
        data-mas-condition={condition.toLowerCase()}
        data-mas-stock={soldOut ? "out" : "in"}
        {...comparisonAttributes(comparison)}
      >
        <div className="min-w-0 lg:col-span-6">
          <ProductGallery photos={item.photos} alt={item.modelName} />
        </div>
        <div className="flex min-w-0 flex-col gap-6 overflow-hidden rounded-lg border-0 bg-surface p-5 shadow-xs md:p-6 lg:sticky lg:top-24 lg:col-span-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-2">
              {brand ? (
                <Link href={brandHref(brand.slug)} aria-label={t("brandLink", { brand: brand.name })} dir="auto" className="product-brand flex items-center gap-2 self-start text-overline uppercase text-text-3 hover:text-link">
                  <BrandMark logoStorageKey={brand.logoStorageKey} slug={brand.slug} name={brand.name} size="sm" />
                  {brand.name}
                </Link>
              ) : null}
              <h1 dir="auto" className="mas-product-title product-title font-display text-h2 text-text md:text-h1">
                <bdi>{item.modelName}</bdi>
              </h1>
            </div>
            <ProductIconActions code={item.code} name={item.modelName} url={url} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Badge className="product-condition" tone={condition === "New" ? "brand" : "neutral"}>{condition === "New" ? td("new") : td("used")}</Badge>
            <StockLine className="mas-availability product-stock" status={stock.status} count={stock.count} />
          </div>
          <KeySpecs rows={keySpecs} />
          <PurchaseBox
            item={{
              code: item.code,
              modelName: item.modelName,
              condition,
              warrantyLabel: storefront.warrantyEnabled ? item.warrantyLabel : null,
              thumbnailStorageKey: item.photos[0]?.thumbnailStorageKey ?? null,
              available: item.available,
              prices: item.prices,
              priceOptions: item.priceOptions,
              priceLabels: item.priceLabels,
              offerPrice: item.offerPrice ?? null,
              offerEndsAtUtc: item.offerEndsAtUtc ?? null
            }}
            whatsApp={{ number: whatsAppNumber(storefront.contactLinks), template: storefront.whatsAppTemplates.product }}
            pageUrl={siteUrl(storefront.domain, productPath(item.slug))}
            locale={locale}
            categoryPriceLabels={effectivePriceLabels(storefront.categoryTree, item.categoryId)}
            storePriceLabels={storefront.priceLabels}
          />
          <div className="border-t border-border pt-5">
            <PurchaseFeatures facts={featureFacts(storefront, shipping?.governorates.length ?? 0, 0)} />
          </div>
        </div>
      </div>

      {soldOut ? <ProductItemRail title={t("alternatives.title")} models={cards(soldOutAlternatives(related))} /> : null}
      <ProductDetails sections={sections} />
      <ProductItemRail title={t("relatedTitle")} href={moreHref} models={cards(related)} />
    </div>
  );
}
