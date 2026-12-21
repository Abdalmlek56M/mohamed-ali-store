import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { unwrap, type Schemas } from "@mas/api-client";
import { SearchX } from "lucide-react";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { Pagination } from "@/components/ds/Pagination";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { CatalogChips } from "@/features/catalog/CatalogChips";
import { CatalogFilters } from "@/features/catalog/CatalogFilters";
import { CatalogHeader } from "@/features/catalog/CatalogHeader";
import { CatalogResults } from "@/features/catalog/CatalogResults";
import { CatalogToolbar } from "@/features/catalog/CatalogToolbar";
import { RequestPartNotice } from "@/features/catalog/RequestPartNotice";
import { StoreProductCard } from "@/features/catalog/StoreProductCard";
import { toItemCard, type CardContext } from "@/features/catalog/item-card-rules";
import { catalogTitle } from "@/features/catalog/catalog-title";
import { PAGE_SIZE, activeFilters, catalogCanonicalPath, catalogHref, parseCatalogParams, toApiQuery, type RawParams } from "@/features/catalog/catalog-query";
import { required } from "@/lib/api/required";
import { createServerApi } from "@/lib/api/server";
import { categoryBySlug } from "@/lib/categories";
import { routing } from "@/i18n/routing";
import { fillTemplate, whatsAppNumber, whatsAppUrl } from "@/lib/contact";
import { loadStorefront } from "@/lib/storefront";
import { responsiveGridClass } from "@/lib/storefront-layout";
import { pageSeo } from "@/lib/seo/page-seo";

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<RawParams>;
}

/** The catalog state from the URL; an unknown category slug is ignored (with its spec filters), and so is an unknown brand. */
async function resolve(searchParams: Promise<RawParams>) {
  const storefront = await loadStorefront();
  const parsed = parseCatalogParams(await searchParams);
  const category = parsed.category ? categoryBySlug(storefront.categoryTree, parsed.category) : undefined;
  const brand = parsed.brand ? storefront.brands.find((entry) => entry.slug === parsed.brand) : undefined;
  const state = {
    ...parsed,
    ...(parsed.category && !category ? { category: null, specs: {} } : {}),
    ...(parsed.brand && !brand ? { brand: null } : {})
  };
  return { storefront, state, category, brand };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  setRequestLocale(locale);
  const { state, category, brand } = await resolve(searchParams);
  const seo = await pageSeo(locale, catalogCanonicalPath(state));
  // Search results and filtered views point at their category page; search results stay out of the index.
  return { title: await catalogTitle(state, category, brand, locale), ...seo, ...(state.search ? { robots: { index: false, follow: true } } : {}) };
}

async function loadItems(query: ReturnType<typeof toApiQuery>): Promise<Schemas["StoreItemPage"] | null> {
  try {
    return await required(unwrap(createServerApi().GET("/api/v1/store/items", { params: { query } })));
  } catch (error) {
    console.warn("Catalog items unavailable:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** `next/image` sizes of a grid card: 2 / 3 / 4 spacious columns beside the sidebar. */
const CARD_SIZES = "(min-width: 1280px) 22vw, (min-width: 768px) 32vw, 50vw";

export default async function ProductsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("catalog");
  const { storefront, state, category, brand } = await resolve(searchParams);
  const shopWhatsApp = whatsAppNumber(storefront.contactLinks);
  const requestPartHref = storefront.servicesEnabled
    ? "/services"
    : shopWhatsApp
      ? whatsAppUrl(shopWhatsApp, fillTemplate(storefront.whatsAppTemplates.general, {}))
      : "/feedback";
  const result = await loadItems(toApiQuery(state, { categoryId: category?.id ?? null, brandId: brand?.id ?? null }, storefront.showSoldOut));
  const context: CardContext = {
    tree: storefront.categoryTree,
    brandNames: Object.fromEntries(storefront.brands.map((entry) => [entry.id, entry.name])),
    warrantyEnabled: storefront.warrantyEnabled,
    locale
  };
  const models = (result?.items ?? []).flatMap((item) => toItemCard(item, context) ?? []);
  const total = result?.total ?? 0;
  const filtered = activeFilters(state).length;
  const catalogLayout = storefront.layout.catalog;
  const list = state.view === "list" || (state.view !== "grid" && catalogLayout.cardVariant === "compact");
  const gridClass = responsiveGridClass(catalogLayout.desktopGridColumns, catalogLayout.mobileGridColumns);
  const cardOptions = {
    showSpecs: catalogLayout.showSpecsOnCard,
    showBrand: catalogLayout.showBrandOnCard,
    showQuickView: catalogLayout.showQuickView
  };
  const categoryCounts: Record<string, number> = {};
  const collectCounts = (list: typeof storefront.categories) => {
    for (const item of list) {
      if (typeof item.availableCount === "number") categoryCounts[item.slug] = item.availableCount;
      if (item.children?.length) collectCounts(item.children);
    }
  };
  collectCounts(storefront.categories);

  const filters = (
    <CatalogFilters
      state={state}
      tree={storefront.categoryTree}
      brands={storefront.brands}
      categoryId={category?.id ?? null}
      showSoldOut={storefront.showSoldOut}
      categoryCounts={categoryCounts}
    />
  );

  return (
    <div className={cx(BAR_CONTAINER, "flex flex-col gap-5 py-6 md:py-8")}>
      <CatalogHeader state={state} tree={storefront.categoryTree} category={category} title={await catalogTitle(state, category, brand, locale)} total={total} />
      <div className="flex items-start gap-8">
        <aside aria-label={t("filters.panelLabel")} className="hidden w-72 shrink-0 overflow-hidden rounded-2xl border-0 bg-surface px-4 py-2 shadow-xs lg:block">
          <div className="-my-px">{filters}</div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <CatalogToolbar state={state} filters={filters} activeCount={filtered} />
          <CatalogChips state={state} tree={storefront.categoryTree} brands={storefront.brands} />
          <CatalogResults>
            {result === null ? (
              <Alert tone="danger">{t("loadFailed")}</Alert>
            ) : models.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title={state.search ? t("empty.searchTitle", { query: state.search }) : filtered > 0 ? t("empty.title") : t("empty.noneTitle")}
                description={filtered > 0 ? t("empty.body") : t("empty.noneBody")}
                action={
                  filtered > 0 ? (
                    <Button href="/products" variant="outline">
                      {t("empty.clear")}
                    </Button>
                  ) : undefined
                }
                className="rounded-md border border-border bg-surface"
              />
            ) : (
              <ul data-page={state.page} data-total={total} className={cx("product-list grid gap-4 md:gap-5", list ? "grid-cols-1" : gridClass)}>
                {models.map((model, index) => (
                  <li key={model.code} className="min-w-0">
                    <StoreProductCard model={model} variant={list ? "list" : "grid"} sizes={list ? undefined : CARD_SIZES}
                      eager={index < (list ? 1 : 2)} displayOptions={cardOptions} />
                  </li>
                ))}
              </ul>
            )}
            {total > PAGE_SIZE ? <Pagination className="product-pagination" page={state.page} pageSize={PAGE_SIZE} total={total} hrefFor={(page) => catalogHref(state, { page })} /> : null}
          </CatalogResults>
          <RequestPartNotice href={requestPartHref} />
        </div>
      </div>
    </div>
  );
}
