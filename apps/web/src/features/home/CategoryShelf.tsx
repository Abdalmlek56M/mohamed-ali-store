import { getLocale, getTranslations } from "next-intl/server";
import { CategoryTile } from "@/components/ds/CategoryTile";
import { ProductRail } from "@/components/ds/ProductRail";
import { CATEGORY_LUCIDE } from "@/components/site/category-lucide";
import { categoryCatalogHref } from "@/components/site/site-nav-rules";
import { categoryIconKey } from "@/lib/category-icon-rules";
import { localizedName } from "@/lib/localized-name";
import type { MenuCategory } from "@/lib/storefront";

/** "Shop by Category": a horizontal scrolling rail of tiles with the owner's icon for every menu category. */
export async function CategoryShelf({ categories }: { categories: readonly MenuCategory[] }) {
  if (categories.length === 0) return null;
  const [t, locale] = await Promise.all([getTranslations("home.categories"), getLocale()]);

  return (
    <ProductRail
      title={t("title")}
      href="/products"
      itemClassName="w-32 sm:w-36"
      items={categories.map((category) => (
        <CategoryTile
          key={category.id}
          name={localizedName(category, locale)}
          href={categoryCatalogHref(category.slug)}
          icon={CATEGORY_LUCIDE[categoryIconKey(category.slug, category.icon)]}
          count={category.availableCount && category.availableCount > 0 ? category.availableCount : undefined}
          className="h-full"
        />
      ))}
    />
  );
}
