import { getTranslations } from "next-intl/server";
import { BrandTile } from "@/components/ds/BrandTile";
import { ProductRail } from "@/components/ds/ProductRail";
import { mediaUrl } from "@/lib/media";
import type { Brand } from "@/lib/storefront";
import { brandHref } from "./home-rules";

/** "Brands": auto-scrolling horizontal showcase of active brand logos/marks linking to the catalog. */
export async function BrandsRail({ brands }: { brands: readonly Brand[] }) {
  if (brands.length === 0) return null;
  const t = await getTranslations("home.brands");

  return (
    <ProductRail
      title={t("title")}
      iconKey="brands"
      autoScroll
      itemClassName="w-44 sm:w-52"
      items={brands.map((brand) => (
        <BrandTile key={brand.id} name={brand.name} href={brandHref(brand.slug)} {...(brand.logoStorageKey ? { logoSrc: mediaUrl(brand.logoStorageKey) } : {})} />
      ))}
    />
  );
}
