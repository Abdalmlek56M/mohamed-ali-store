import { Home, SearchX } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Button } from "@/components/ds/Button";
import { CategoryTile } from "@/components/ds/CategoryTile";
import { ICON_STROKE } from "@/components/ds/variants";
import { CATEGORY_LUCIDE } from "@/components/site/category-lucide";
import { NotFoundSearch } from "@/components/site/NotFoundSearch";
import { categoryCatalogHref } from "@/components/site/site-nav-rules";
import { categoryIconKey } from "@/lib/category-icon-rules";
import { localizedName } from "@/lib/localized-name";
import { loadStorefront } from "@/lib/storefront";

export default async function NotFound() {
  const [t, locale, storefront] = await Promise.all([getTranslations("notFound"), getLocale(), loadStorefront()]);
  const popular = storefront.categories.slice(0, 6);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-8 px-4 py-12 text-center sm:px-6 sm:py-16">
      <div className="flex flex-col items-center gap-3">
        <span className="inline-flex size-14 items-center justify-center rounded-full bg-surface-3 text-text-2">
          <SearchX className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>
        <span className="font-price text-overline text-text-3">404</span>
        <h1 className="font-display text-h1 text-text">{t("title")}</h1>
        <p className="max-w-prose text-body text-text-2">{t("description")}</p>
      </div>

      <NotFoundSearch />

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button href="/" variant="primary" iconStart={Home}>
          {t("home")}
        </Button>
        <Button href="/products" variant="outline">
          {t("browseProducts")}
        </Button>
      </div>

      {popular.length > 0 ? (
        <section className="flex w-full flex-col gap-4 pt-2 text-start">
          <h2 className="text-center font-display text-h3 text-text">{t("popularCategories")}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {popular.map((category) => (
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
      ) : null}
    </div>
  );
}
