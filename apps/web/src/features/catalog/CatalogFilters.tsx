"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Accordion, type AccordionItem } from "@/components/ds/Accordion";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { FilterChip } from "@/components/ds/FilterChip";
import { PriceRange } from "@/components/ds/PriceRange";
import { cx } from "@/components/ds/variants";
import { Link } from "@/i18n/navigation";
import { categoryPath, effectiveSpecs, type CategoryNode } from "@/lib/categories";
import { localizedName } from "@/lib/localized-name";
import type { Brand } from "@/lib/storefront";
import { resolveBrandLogo } from "@/features/home/brand-logo-rules";
import { BrandMark } from "./BrandMark";
import { catalogHref, type CatalogState } from "./catalog-query";
import { BRAND_PREVIEW, priceBounds, visibleBrands } from "./catalog-filter-rules";
import { useCatalogNavigate } from "./use-catalog-navigate";

interface CatalogFiltersProps {
  state: CatalogState;
  tree: CategoryNode[];
  brands: Brand[];
  /** Id of the selected category (the spec filters come from it). */
  categoryId: string | null;
  showSoldOut: boolean;
}

const ROW = "flex min-h-9 items-center rounded-xl px-2.5 text-body transition-colors duration-150 ease-standard hover:bg-surface-2";

function CategoryList({ nodes, state, openIds, locale }: { nodes: CategoryNode[]; state: CatalogState; openIds: ReadonlySet<string>; locale: string }) {
  return (
    <ul className="flex flex-col">
      {nodes.map((node) => {
        const selected = state.category === node.slug;
        return (
          <li key={node.id}>
            <Link
              href={catalogHref(state, { category: selected ? null : node.slug })}
              aria-current={selected ? "true" : undefined}
              className={cx(ROW, selected ? "bg-primary-soft font-semibold text-link" : openIds.has(node.id) ? "font-semibold text-text" : "text-text-2")}
            >
              <span className="min-w-0 flex-1 truncate">{localizedName(node, locale)}</span>
            </Link>
            {openIds.has(node.id) && node.children.length > 0 ? (
              <div className="ms-3 border-s border-border ps-2">
                <CategoryList nodes={node.children} state={state} openIds={openIds} locale={locale} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function PriceFilter({ state }: { state: CatalogState }) {
  const t = useTranslations("catalog.filters");
  const go = useCatalogNavigate();
  const [value, setValue] = useState({ min: state.min?.toString() ?? "", max: state.max?.toString() ?? "" });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        go(catalogHref(state, priceBounds(value.min, value.max)));
      }}
      className="flex flex-col gap-3"
    >
      <PriceRange value={value} onChange={setValue} legend={t("priceRange")} />
      <Button type="submit" variant="outline" size="sm" fullWidth>
        {t("apply")}
      </Button>
    </form>
  );
}

function BrandFilter({ state, brands }: { state: CatalogState; brands: Brand[] }) {
  const t = useTranslations("catalog.filters");
  const go = useCatalogNavigate();
  const [expanded, setExpanded] = useState(false);
  const ordered = [...brands].sort((a, b) => {
    const aHas = resolveBrandLogo(a.slug, a.name, a.logoStorageKey) ? 0 : 1;
    const bHas = resolveBrandLogo(b.slug, b.name, b.logoStorageKey) ? 0 : 1;
    return aHas - bHas;
  });
  const shown = visibleBrands(ordered, state.brand, expanded);

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {shown.map((brand) => {
          const selected = state.brand === brand.slug;
          return (
            <li key={brand.id} className="flex items-center justify-between gap-2">
              <Checkbox label={brand.name} checked={selected} onChange={() => go(catalogHref(state, { brand: selected ? null : brand.slug }))} />
              <BrandMark logoStorageKey={brand.logoStorageKey} slug={brand.slug} name={brand.name} size="sm" />
            </li>
          );
        })}
      </ul>
      {brands.length > BRAND_PREVIEW ? (
        <Button variant="link" size="sm" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)} className="self-start">
          {expanded ? t("showLess") : t("showMore", { count: brands.length - BRAND_PREVIEW })}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The filter sidebar (also the body of the phone drawer): category tree, price, brand, availability and the spec
 * filters of the chosen category (condition New/Used lives in the prominent centered header toggle to avoid duplication).
 */
export function CatalogFilters({ state, tree, brands, categoryId, showSoldOut }: CatalogFiltersProps) {
  const t = useTranslations("catalog.filters");
  const locale = useLocale();
  const go = useCatalogNavigate();
  const openIds = new Set(categoryId ? categoryPath(tree, categoryId).map((node) => node.id) : []);
  const specs = categoryId ? effectiveSpecs(tree, categoryId, locale).filter((spec) => spec.isFilter && spec.options.length > 0) : [];

  const items: AccordionItem[] = [
    ...(tree.length > 0
      ? [{
          id: "category",
          title: t("category"),
          defaultOpen: true,
          content: (
            <div className="flex flex-col">
              {state.category ? (
                <Link href={catalogHref(state, { category: null })} className={cx(ROW, "text-link")}>
                  {t("allCategories")}
                </Link>
              ) : null}
              <CategoryList nodes={tree} state={state} openIds={openIds} locale={locale} />
            </div>
          )
        }]
      : []),
    { id: "price", title: t("price"), defaultOpen: true, content: <PriceFilter key={`${state.min}-${state.max}`} state={state} /> },
    ...(brands.length > 0 ? [{ id: "brand", title: t("brand"), defaultOpen: true, content: <BrandFilter state={state} brands={brands} /> }] : []),
    ...(showSoldOut
      ? [{
          id: "availability",
          title: t("availability"),
          defaultOpen: true,
          content: <Checkbox label={t("inStock")} checked={state.stock === "in"} onChange={() => go(catalogHref(state, { stock: state.stock === "in" ? "all" : "in" }))} />
        }]
      : []),
    ...specs.map((spec) => {
      const rest = Object.fromEntries(Object.entries(state.specs).filter(([key]) => key !== spec.key));
      return {
        id: `spec.${spec.key}`,
        title: spec.name,
        defaultOpen: true,
        content: (
          <div className="flex flex-wrap gap-2">
            {spec.options.map((option) => {
              const selected = state.specs[spec.key] === option;
              return <FilterChip key={option} label={option} selected={selected} onToggle={() => go(catalogHref(state, { specs: selected ? rest : { ...rest, [spec.key]: option } }))} />;
            })}
          </div>
        )
      };
    })
  ];

  return <Accordion items={items} />;
}
