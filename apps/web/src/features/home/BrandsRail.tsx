import { getTranslations } from "next-intl/server";
import { BrandTile } from "@/components/ds/BrandTile";
import { ProductRail } from "@/components/ds/ProductRail";
import { mediaUrl } from "@/lib/media";
import type { Brand } from "@/lib/storefront";
import { brandHref } from "./home-rules";

/** "Brands": the active brands, each opening the catalog for it (the logo when the brand has one, else its name). */
export async function BrandsRail({ brands }: { brands: readonly Brand[] }) {
  if (brands.length === 0) return null;
  const t = await getTranslations("home.brands");

  return (
    <ProductRail
      title={t("title")}
      itemClassName="w-36 sm:w-44"
      items={brands.map((brand) => (
        <BrandTile key={brand.id} name={brand.name} href={brandHref(brand.slug)} {...(brand.logoStorageKey ? { logoSrc: mediaUrl(brand.logoStorageKey) } : {})} />
      ))}
    />
  );
}
