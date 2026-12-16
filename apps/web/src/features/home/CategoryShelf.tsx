import { getLocale, getTranslations } from "next-intl/server";
import { CategoryTile } from "@/components/ds/CategoryTile";
import { ProductRail } from "@/components/ds/ProductRail";
import { CATEGORY_LUCIDE } from "@/components/site/category-lucide";
import { categoryCatalogHref } from "@/components/site/site-nav-rules";
import { categoryIconKey } from "@/lib/category-icon-rules";
import { localizedName } from "@/lib/localized-name";
import type { MenuCategory } from "@/lib/storefront";
import { categoryShowcaseImage } from "./category-image-rules";

/** "Shop by Category": frameless horizontal showcase of transparent studio hardware visuals (with product photo or icon fallback). */
export async function CategoryShelf({
  categories,
  categoryImages = {}
}: {
  categories: readonly MenuCategory[];
  categoryImages?: Record<string, string>;
}) {
  if (categories.length === 0) return null;
  const [t, locale] = await Promise.all([getTranslations("home.categories"), getLocale()]);

  return (
    <ProductRail
      title={t("title")}
      iconKey="categories"
      href="/products"
      itemClassName="w-36 sm:w-44 lg:w-48"
      items={categories.map((category) => {
        const imageSrc = categoryShowcaseImage(category.slug, category.icon, categoryImages[category.id]);
        return (
          <CategoryTile
            key={category.id}
            name={localizedName(category, locale)}
            href={categoryCatalogHref(category.slug)}
            icon={CATEGORY_LUCIDE[categoryIconKey(category.slug, category.icon)]}
            {...(imageSrc ? { imageSrc } : {})}
            className="h-full"
          />
        );
      })}
    />
  );
}
