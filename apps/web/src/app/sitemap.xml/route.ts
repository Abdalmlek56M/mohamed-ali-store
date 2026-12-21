import { publishedSlugs, sitemapXml } from "@/lib/seo/sitemap-rules";
import { unwrap } from "@mas/api-client";
import { categoryCatalogHref as categoryHref } from "@/components/site/site-nav-rules";
import { publishedPolicySlugs } from "@/features/policies/published-policies";
import { createServerApi } from "@/lib/api/server";
import { routing } from "@/i18n/routing";
import { indexableLocales, productPath } from "@/lib/seo/urls";
import { loadStorefront } from "@/lib/storefront";
import type { CategoryNode } from "@/lib/categories";

const STATIC_PATHS = ["/", "/products", "/builds", "/customer-builds", "/builder", "/services", "/faq", "/warranty", "/feedback"];

async function itemSlugs() {
  const api = createServerApi({ fresh: true });
  return publishedSlugs(async after => {
    const batch = await unwrap(api.GET("/api/v1/store/item-slugs", { params: { query: { after } } }));
    if (!batch) throw new Error("Missing sitemap response");
    return batch;
  });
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

/** Keep the expensive catalog walk independent of the language used to render each page. */
async function snapshot() {
  const [storefront, items, builds, policies] = await Promise.all([
    loadStorefront(true),
    itemSlugs(),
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
  return [...new Set(paths)];
}

// Share concurrent settings reads, without carrying a disabled language into the next request.
let pendingLocales: Promise<readonly string[]> | undefined;
function currentLocales() {
  pendingLocales ??= unwrap(createServerApi({ fresh: true }).GET("/api/v1/storefront/settings"))
    .then(settings => {
      if (!settings?.language) throw new Error("Missing language settings");
      return indexableLocales(routing.locales, settings.language.englishEnabled ?? true);
    })
    .finally(() => { pendingLocales = undefined; });
  return pendingLocales;
}

// Share the cursor walk, including concurrent requests. Cache paths, never the full XML or live prices.
let cached: ReturnType<typeof snapshot> | undefined;
let expires = 0;

export async function GET(request: Request) {
  const part = new URL(request.url).searchParams.get("part");
  if (!cached || Date.now() >= expires) {
    expires = Date.now() + 3600_000;
    cached = snapshot().catch(error => {
      cached = undefined;
      console.warn("Sitemap snapshot unavailable", error instanceof Error ? error.message : error);
      throw error;
    });
  }
  const data = await Promise.all([cached, currentLocales()]).catch(() => null);
  if (!data) return new Response(null, { status: 503, headers: { "Retry-After": "60" } });
  const [paths, locales] = data;
  const xml = sitemapXml(paths, locales, part);
  if (!xml) return new Response(null, { status: 404 });
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, no-cache" } });
}
