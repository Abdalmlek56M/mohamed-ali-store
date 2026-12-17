import { Award } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BrandTile } from "@/components/ds/BrandTile";
import { SectionHeader } from "@/components/ds/SectionHeader";
import { mediaUrl } from "@/lib/media";
import type { Brand } from "@/lib/storefront";
import { resolveBrandLogo, SHOWCASE_BRANDS } from "./brand-logo-rules";
import { brandHref } from "./home-rules";

/** "Shop by Brand": sleek 2-row responsive brand showcase grid with official brand SVG logos (UpToDate style). */
export async function BrandsRail({ brands }: { brands: readonly Brand[] }) {
  const t = await getTranslations("home.brands");

  // Merge store DB brands with curated showcase brands (avoiding duplicate slugs) so at least 10 crisp logos display.
  const seen = new Set<string>();
  const items: { id: string; name: string; slug: string; logoSrc?: string }[] = [];

  for (const brand of brands) {
    const key = brand.slug.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const uploaded = brand.logoStorageKey ? mediaUrl(brand.logoStorageKey) : undefined;
    const logoSrc = resolveBrandLogo(brand.slug, brand.name, uploaded);
    items.push({ id: brand.id, name: brand.name, slug: brand.slug, ...(logoSrc ? { logoSrc } : {}) });
  }

  for (const showcase of SHOWCASE_BRANDS) {
    if (items.length >= 10) break;
    if (seen.has(showcase.slug)) continue;
    seen.add(showcase.slug);
    items.push(showcase);
  }

  if (items.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      <SectionHeader title={t("title")} icon={Award} href="/products" />
      <ul role="list" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 lg:gap-4">
        {items.slice(0, 10).map((brand) => (
          <li key={brand.id}>
            <BrandTile name={brand.name} href={brandHref(brand.slug)} {...(brand.logoSrc ? { logoSrc: brand.logoSrc } : {})} className="h-full" />
          </li>
        ))}
      </ul>
    </section>
  );
}
