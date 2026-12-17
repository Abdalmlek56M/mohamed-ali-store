import { getTranslations } from "next-intl/server";
import { mediaUrl } from "@/lib/media";
import type { Brand } from "@/lib/storefront";
import { resolveBrandLogo, SHOWCASE_BRANDS } from "./brand-logo-rules";
import { BrandsScroller, type BrandShowcaseItem } from "./BrandsScroller";
import { brandHref } from "./home-rules";

/** "Shop by Brand": compact 2-row horizontally scrollable showcase with real official brand logos prioritized first. */
export async function BrandsRail({ brands }: { brands: readonly Brand[] }) {
  const t = await getTranslations("home.brands");

  const seen = new Set<string>();
  const withLogo: BrandShowcaseItem[] = [];
  const textOnly: BrandShowcaseItem[] = [];

  for (const brand of brands) {
    const key = brand.slug.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const uploaded = brand.logoStorageKey ? mediaUrl(brand.logoStorageKey) : undefined;
    const logoSrc = resolveBrandLogo(brand.slug, brand.name, brand.logoStorageKey, uploaded);
    const count = brand.availableCount ?? 0;
    const countLabel = count > 0 ? t("products", { count }) : undefined;
    const entry: BrandShowcaseItem = {
      id: brand.id,
      name: brand.name,
      href: brandHref(brand.slug),
      ...(logoSrc ? { logoSrc } : {}),
      ...(countLabel ? { countLabel } : {})
    };
    if (logoSrc) withLogo.push(entry);
    else textOnly.push(entry);
  }

  for (const showcase of SHOWCASE_BRANDS) {
    if (seen.has(showcase.slug)) continue;
    seen.add(showcase.slug);
    withLogo.push({ id: showcase.id, name: showcase.name, href: brandHref(showcase.slug), logoSrc: showcase.logoSrc });
  }

  const items = [...withLogo, ...textOnly];
  if (items.length === 0) return null;

  return <BrandsScroller title={t("title")} items={items} />;
}
