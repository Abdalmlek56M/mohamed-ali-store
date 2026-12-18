import type { MetadataRoute } from "next";
import { unwrap } from "@mas/api-client";
import { categoryCatalogHref as categoryHref } from "@/components/site/site-nav-rules";
import { publishedPolicySlugs } from "@/features/policies/published-policies";
import { createServerApi } from "@/lib/api/server";
import { indexedLocales } from "@/lib/seo/page-seo";
import { absoluteUrl, languageAlternates, localizedPath, productPath } from "@/lib/seo/urls";
import { loadStorefront } from "@/lib/storefront";
import type { CategoryNode } from "@/lib/categories";

/** Rebuilt at most hourly, so new items, builds and categories reach the sitemap without a deploy. */
export const revalidate = 3600;

const STATIC_PATHS = ["/", "/products", "/builds", "/customer-builds", "/builder", "/services", "/faq", "/warranty", "/feedback"];
// Reserve room for other routes in the 50,000 URL limit even with both languages.
const MAX_ITEMS = 24_000;

async function itemSlugs(): Promise<string[]> {
  const api = createServerApi({ forIndex: true });
  const slugs: string[] = [];
  while (slugs.length < MAX_ITEMS) {
    const after = slugs.at(-1);
    const batch = await unwrap(api.GET("/api/v1/store/item-slugs", { params: { query: { after } } }));
    if (!batch?.length || batch.at(-1) === after) break;
    slugs.push(...batch.slice(0, MAX_ITEMS - slugs.length));
  }
  return slugs;
}

async function buildCodes(): Promise<string[]> {
  return ((await unwrap(createServerApi({ forIndex: true }).GET("/api/v1/store/assemblies"))) ?? []).map((build) => build.code);
}

async function policyPaths(): Promise<string[]> {
  return (await publishedPolicySlugs()).map((slug) => `/policies/${slug}`);
}

function categoryPaths(nodes: CategoryNode[]): string[] {
  return nodes.flatMap((node) => [categoryHref(node.slug), ...categoryPaths(node.children)]);
}

/** A failing source only drops its own URLs (the rest of the sitemap is still served). */
async function settle(source: Promise<string[]>, name: string): Promise<string[]> {
  try {
    return await source;
  } catch (error) {
    console.warn(`Sitemap: ${name} unavailable:`, error instanceof Error ? error.message : error);
    return [];
  }
}

/** Every indexable public page in every indexed locale, each with its hreflang alternates. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [storefront, locales, items, builds, policies] = await Promise.all([
    loadStorefront(true),
    indexedLocales(true),
    settle(itemSlugs(), "items"),
    settle(buildCodes(), "builds"),
    settle(policyPaths(), "policies")
  ]);
  const paths = [
    // Pages switched off in the store settings are not listed (they answer 404).
    ...STATIC_PATHS.filter((path) => (path !== "/services" || storefront.servicesEnabled) && (path !== "/warranty" || storefront.warrantyEnabled) && (path !== "/customer-builds" || storefront.buildSharingEnabled)),
    ...categoryPaths(storefront.categoryTree),
    ...policies,
    ...builds.map((code) => `/builds/${code}`),
    ...items.map(productPath)
  ];
  return paths.flatMap((path) =>
    locales.map((locale) => ({
      url: absoluteUrl(localizedPath(locale, path)),
      ...(locales.length > 1 ? { alternates: { languages: languageAlternates(path, locales) } } : {})
    }))
  );
}
