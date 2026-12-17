import { getTranslations } from "next-intl/server";
import { mediaUrl } from "@/lib/media";
import type { Brand } from "@/lib/storefront";
import { resolveBrandLogo, SHOWCASE_BRANDS } from "./brand-logo-rules";
import { BrandsScroller, type BrandShowcaseItem } from "./BrandsScroller";
import { brandHref } from "./home-rules";

/** "Shop by Brand": compact 2-row horizontally scrollable showcase of official brand logos with smooth arrows. */
export async function BrandsRail({ brands }: { brands: readonly Brand[] }) {
  const t = await getTranslations("home.brands");

  const seen = new Set<string>();
  const items: BrandShowcaseItem[] = [];

  for (const brand of brands) {
    const key = brand.slug.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const uploaded = brand.logoStorageKey ? mediaUrl(brand.logoStorageKey) : undefined;
    const logoSrc = resolveBrandLogo(brand.slug, brand.name, uploaded);
    items.push({ id: brand.id, name: brand.name, href: brandHref(brand.slug), ...(logoSrc ? { logoSrc } : {}) });
  }

  for (const showcase of SHOWCASE_BRANDS) {
    if (seen.has(showcase.slug)) continue;
    seen.add(showcase.slug);
    items.push({ id: showcase.id, name: showcase.name, href: brandHref(showcase.slug), logoSrc: showcase.logoSrc });
  }

  if (items.length === 0) return null;

  return <BrandsScroller title={t("title")} items={items} />;
}
