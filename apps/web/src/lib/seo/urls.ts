/** English is the default locale and has no URL prefix (`localePrefix: "as-needed"`, same as `i18n/routing.ts`); Arabic lives under `/ar`. */
const DEFAULT_LOCALE = "en";
const DEV_ORIGIN = "http://localhost:3100";

/** The default URL stays English even when the store only indexes its Arabic pages. */
export function indexableLocales(locales: readonly string[], englishEnabled: boolean): readonly string[] {
  return englishEnabled ? locales : locales.filter(locale => locale !== "en");
}

/** The public origin from `NEXT_PUBLIC_SITE_URL` (production: https://mohamedalistore.com), without a trailing slash. */
export function siteOrigin(raw: string | undefined = process.env.NEXT_PUBLIC_SITE_URL): string {
  return (raw?.trim() || DEV_ORIGIN).replace(/\/+$/, "");
}

/** A storefront path in a locale: English as is, Arabic under `/ar` (`/` becomes `/ar`). */
export function localizedPath(locale: string, path: string): string {
  if (locale === DEFAULT_LOCALE) return path;
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

export function absoluteUrl(path: string, origin: string = siteOrigin()): string {
  return `${origin}${path}`;
}

/** hreflang map for a path: every listed locale plus `x-default` (the English page). */
export function languageAlternates(path: string, locales: readonly string[], origin: string = siteOrigin()): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of locales) languages[locale] = absoluteUrl(localizedPath(locale, path), origin);
  languages["x-default"] = absoluteUrl(localizedPath(DEFAULT_LOCALE, path), origin);
  return languages;
}

/** The product page path (owner decision 18 Nov 2026: readable slug, no MA code). */
export function productPath(slug: string): string {
  return `/p/${slug}`;
}

const LEGACY_PRODUCT = /^\/(?:(ar|en)\/)?products\/(ma-?\d+)\/?$/i;

/** An old `/products/MA-0142` link (any locale prefix), which now redirects (301) to the product's slug. */
export function parseLegacyProductPath(pathname: string): { locale: string; code: string } | null {
  const match = LEGACY_PRODUCT.exec(pathname);
  return match ? { locale: match[1]?.toLowerCase() ?? DEFAULT_LOCALE, code: match[2] ?? "" } : null;
}
