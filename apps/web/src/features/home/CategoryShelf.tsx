import { getLocale, getTranslations } from "next-intl/server";
import { CategoryTile } from "@/components/ds/CategoryTile";
import { SectionHeader } from "@/components/ds/SectionHeader";
import { CATEGORY_LUCIDE } from "@/components/site/category-lucide";
import { categoryCatalogHref } from "@/components/site/site-nav-rules";
import { categoryIconKey } from "@/components/ui/category-icon-rules";
import { localizedName } from "@/lib/localized-name";
import type { MenuCategory } from "@/lib/storefront";

/** "Shop by Category": a tile with the owner's icon for every menu category (the API sends no item counts yet). */
export async function CategoryShelf({ categories }: { categories: readonly MenuCategory[] }) {
  if (categories.length === 0) return null;
  const [t, locale] = await Promise.all([getTranslations("home.categories"), getLocale()]);

  return (
    <section className="flex flex-col gap-4">
      <SectionHeader title={t("title")} href="/products" />
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:gap-4 lg:grid-cols-6 xl:grid-cols-8">
        {categories.map((category) => (
          <li key={category.id}>
            <CategoryTile
              name={localizedName(category, locale)}
              href={categoryCatalogHref(category.slug)}
              icon={CATEGORY_LUCIDE[categoryIconKey(category.slug, category.icon)]}
              className="h-full"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
