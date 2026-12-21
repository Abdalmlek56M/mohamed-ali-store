import "server-only";
import type { Metadata } from "next";
import { routing } from "@/i18n/routing";
import { loadStorefront } from "@/lib/storefront";
import { BRAND_NAME } from "./brand";
import { absoluteUrl, indexableLocales, languageAlternates, localizedPath, siteOrigin } from "./urls";

/**
 * Canonical URL and hreflang alternates of a public page (`path` without the locale prefix, query included when it is
 * part of the page's identity). An English page while English is off is kept out of the index instead.
 */
export async function pageSeo(locale: string, path: string): Promise<Pick<Metadata, "alternates" | "robots">> {
  const { englishEnabled } = await loadStorefront();
  const locales = indexableLocales(routing.locales, englishEnabled);
  const canonical = absoluteUrl(localizedPath(locale, path));
  if (!locales.includes(locale)) return { alternates: { canonical }, robots: { index: false, follow: true } };
  return { alternates: { canonical, ...(locales.length > 1 ? { languages: languageAlternates(path, locales) } : {}) } };
}

/** `@id` of the store's Organization node, so product offers can point at the seller. */
export function organizationId(): string {
  return `${siteOrigin()}/#organization`;
}

/**
 * Open Graph fields every page shares, with the default share image (`/opengraph-image`, outside the locale
 * routing). A page that sets its own `openGraph` spreads these first (metadata merges shallowly) and may replace `images`.
 */
export function openGraphBase(locale: string) {
  return {
    siteName: BRAND_NAME,
    locale: locale === "en" ? "en_US" : "ar_EG",
    type: "website" as const,
    images: [{ url: absoluteUrl("/opengraph-image"), width: 1200, height: 630, alt: BRAND_NAME }]
  };
}
