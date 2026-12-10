import { getLocale, getTranslations } from "next-intl/server";
import { categoryBySlug, effectiveSpecs, type CategoryNode } from "@/lib/categories";
import { localizedName } from "@/lib/localized-name";
import type { Brand } from "@/lib/storefront";
import { ActiveFilters } from "./ActiveFilters";
import { activeFilters, catalogHref, type ActiveFilter, type CatalogState } from "./catalog-query";

/** The filters that are on, labelled in the page's language, as removable chips. */
export async function CatalogChips({ state, tree, brands }: { state: CatalogState; tree: CategoryNode[]; brands: Brand[] }) {
  const t = await getTranslations("catalog");
  const tc = await getTranslations("common.condition");
  const locale = await getLocale();

  function label(filter: ActiveFilter): string {
    switch (filter.kind) {
      case "search":
        return t("chips.search", { query: filter.value });
      case "category": {
        const category = categoryBySlug(tree, filter.value);
        return category ? localizedName(category, locale) : filter.value;
      }
      case "brand":
        return brands.find((brand) => brand.slug === filter.value)?.name ?? filter.value;
      case "condition":
        return tc(filter.value === "New" ? "New" : "Used");
      case "stock":
        return t("chips.inStock");
      case "price":
        return state.min !== null && state.max !== null
          ? t("chips.priceBetween", { min: state.min, max: state.max })
          : state.min !== null
            ? t("chips.priceFrom", { min: state.min })
            : t("chips.priceTo", { max: state.max ?? 0 });
      case "spec": {
        const category = state.category ? categoryBySlug(tree, state.category) : undefined;
        const specs = category ? effectiveSpecs(tree, category.id, locale) : [];
        return `${specs.find((spec) => spec.key === filter.specKey)?.name ?? filter.specKey ?? ""}: ${filter.value}`;
      }
    }
  }

  const chips = activeFilters(state).map((filter) => ({ id: filter.id, label: label(filter), href: catalogHref(state, filter.clear) }));
  return <ActiveFilters chips={chips} />;
}
