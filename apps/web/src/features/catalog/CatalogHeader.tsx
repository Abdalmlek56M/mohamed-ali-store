import { getLocale, getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { categoryPath, type CategoryNode } from "@/lib/categories";
import { localizedName } from "@/lib/localized-name";
import { catalogHref, type CatalogState } from "./catalog-query";

interface CatalogHeaderProps {
  state: CatalogState;
  tree: CategoryNode[];
  category: CategoryNode | undefined;
  title: string;
  total: number;
}

/** Breadcrumbs, the page title (category, search or "All products") and the number of results. */
export async function CatalogHeader({ state, tree, category, title, total }: CatalogHeaderProps) {
  const t = await getTranslations("catalog");
  const locale = await getLocale();
  const trail = (category ? categoryPath(tree, category.id) : []).map((node) => ({
    label: localizedName(node, locale),
    href: catalogHref(state, { category: node.slug, specs: {} })
  }));

  return (
    <header className="flex flex-col gap-2">
      <Breadcrumbs
        items={[
          { label: t("home"), href: "/" },
          ...trail,
          // The category page's title is the category itself; do not repeat it in the trail.
          ...(trail.at(-1)?.label === title ? [] : [{ label: title }])
        ]}
      />
      <h1 className="font-display text-h2 text-text md:text-h1">{title}</h1>
      <p className="text-body text-text-2">
        <span className="font-price">{total}</span> {t("products", { count: total })}
      </p>
    </header>
  );
}
