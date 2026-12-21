"use client";

import { Award, ChevronDown, CircleDollarSign, LayoutGrid, PackageCheck, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Accordion, type AccordionItem } from "@/components/ds/Accordion";
import { Button } from "@/components/ds/Button";
import { Checkbox } from "@/components/ds/Checkbox";
import { FilterChip } from "@/components/ds/FilterChip";
import { PriceRange } from "@/components/ds/PriceRange";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { CATEGORY_LUCIDE } from "@/components/site/category-lucide";
import { Link } from "@/i18n/navigation";
import { categoryPath, effectiveSpecs, type CategoryNode } from "@/lib/categories";
import { categoryIconKey } from "@/lib/category-icon-rules";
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
  /** Optional map of category slug → available product count. */
  categoryCounts?: Readonly<Record<string, number>>;
}

const ROW =
  "group/cat flex min-h-10 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-body transition-[background-color,color,transform] duration-200 ease-standard hover:bg-surface-2";

function CategoryList({
  nodes,
  state,
  openIds,
  expandedIds,
  onToggleExpand,
  categoryCounts,
  locale,
  depth = 0
}: {
  nodes: CategoryNode[];
  state: CatalogState;
  openIds: ReadonlySet<string>;
  expandedIds: ReadonlySet<string>;
  onToggleExpand: (id: string) => void;
  categoryCounts?: Readonly<Record<string, number>>;
  locale: string;
  depth?: number;
}) {
  return (
    <ul className="flex flex-col gap-0.5">
      {nodes.map((node) => {
        const selected = state.category === node.slug;
        const hasChildren = node.children.length > 0;
        const isExpanded = openIds.has(node.id) || expandedIds.has(node.id);
        const Icon = CATEGORY_LUCIDE[categoryIconKey(node.slug)];
        const count = categoryCounts?.[node.slug];

        return (
          <li key={node.id}>
            <div className="flex items-center gap-1">
              {/* A category tree can expose dozens of filter URLs. Load only the selected result. */}
              <Link
                prefetch={false}
                href={catalogHref(state, { category: selected ? null : node.slug })}
                aria-current={selected ? "true" : undefined}
                className={cx(
                  ROW,
                  selected
                    ? "bg-primary-soft font-semibold text-link shadow-2xs"
                    : isExpanded
                      ? "font-semibold text-text"
                      : "text-text-2 hover:text-text"
                )}
              >
                {depth === 0 ? (
                  <span
                    aria-hidden="true"
                    className={cx(
                      "inline-flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors duration-200",
                      selected
                        ? "bg-primary text-on-primary shadow-2xs"
                        : "bg-surface-2 text-text-3 group-hover/cat:bg-primary-soft group-hover/cat:text-link"
                    )}
                  >
                    <Icon className="size-4" strokeWidth={ICON_STROKE} />
                  </span>
                ) : null}
                <span className="min-w-0 flex-1 truncate">{localizedName(node, locale)}</span>
                {count != null && count > 0 ? (
                  <span
                    className={cx(
                      "inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 font-price text-[11px] font-bold tabular-nums",
                      selected ? "bg-primary/15 text-link" : "bg-surface-2 text-text-3"
                    )}
                  >
                    {count}
                  </span>
                ) : null}
              </Link>
              {hasChildren ? (
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-label={localizedName(node, locale)}
                  onClick={() => onToggleExpand(node.id)}
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-text-3 transition-colors duration-200 hover:bg-surface-2 hover:text-link"
                >
                  <ChevronDown
                    className={cx("size-4 transition-transform duration-200 ease-standard", isExpanded && "rotate-180 text-link")}
                    strokeWidth={ICON_STROKE}
                    aria-hidden="true"
                  />
                </button>
              ) : null}
            </div>
            {hasChildren ? (
              <div
                className={cx(
                  "grid transition-[grid-template-rows,opacity] duration-250 ease-standard motion-reduce:transition-none",
                  isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                )}
                aria-hidden={!isExpanded}
              >
                <div className="overflow-hidden">
                  <div className="ms-4 mt-0.5 border-s border-border/70 ps-2.5">
                    <CategoryList
                      nodes={node.children}
                      state={state}
                      openIds={openIds}
                      expandedIds={expandedIds}
                      onToggleExpand={onToggleExpand}
                      categoryCounts={categoryCounts}
                      locale={locale}
                      depth={depth + 1}
                    />
                  </div>
                </div>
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
      <Button type="submit" variant="outline" size="sm" fullWidth className="rounded-xl">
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
    const aCount = a.availableCount ?? 0;
    const bCount = b.availableCount ?? 0;
    if (aCount !== bCount) return bCount - aCount;
    const aHas = resolveBrandLogo(a.slug, a.name, a.logoStorageKey) ? 0 : 1;
    const bHas = resolveBrandLogo(b.slug, b.name, b.logoStorageKey) ? 0 : 1;
    return aHas - bHas;
  });
  const shown = visibleBrands(ordered, state.brand, expanded);

  return (
    <div className="flex flex-col gap-2.5">
      <ul className="flex flex-col gap-1.5">
        {shown.map((brand) => {
          const selected = state.brand === brand.slug;
          const count = brand.availableCount ?? 0;
          return (
            <li key={brand.id} className={cx("flex items-center justify-between gap-2 rounded-xl px-2 py-1 transition-colors duration-150", selected ? "bg-primary-soft/60" : "hover:bg-surface-2/80")}>
              <Checkbox label={brand.name} checked={selected} onChange={() => go(catalogHref(state, { brand: selected ? null : brand.slug }))} />
              <span className="flex shrink-0 items-center gap-1.5">
                {count > 0 ? (
                  <span
                    className={cx(
                      "rounded-full px-1.5 py-0.5 font-price text-[11px] font-semibold tabular-nums",
                      selected ? "bg-primary text-on-primary" : "bg-surface-2 text-text-3"
                    )}
                  >
                    {count}
                  </span>
                ) : null}
                <BrandMark logoStorageKey={brand.logoStorageKey} slug={brand.slug} name={brand.name} size="sm" />
              </span>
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
 * The filter sidebar (also the body of the phone drawer): category tree with hardware icons, item counts & expandable subcategories,
 * price, brand, availability and dynamic hardware spec filters of the chosen category.
 */
export function CatalogFilters({ state, tree, brands, categoryId, showSoldOut, categoryCounts }: CatalogFiltersProps) {
  const t = useTranslations("catalog.filters");
  const locale = useLocale();
  const go = useCatalogNavigate();
  const openIds = new Set(categoryId ? categoryPath(tree, categoryId).map((node) => node.id) : []);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(openIds));
  const specs = categoryId ? effectiveSpecs(tree, categoryId, locale).filter((spec) => spec.isFilter && spec.options.length > 0) : [];

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const items: AccordionItem[] = [
    ...(tree.length > 0
      ? [{
          id: "category",
          title: t("category"),
          icon: LayoutGrid,
          defaultOpen: true,
          content: (
            <div className="flex flex-col gap-0.5">
              {state.category ? (
                <Link prefetch={false} href={catalogHref(state, { category: null })} className={cx(ROW, "font-semibold text-link")}>
                  <span aria-hidden="true" className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-link">
                    <LayoutGrid className="size-4" strokeWidth={ICON_STROKE} />
                  </span>
                  <span>{t("allCategories")}</span>
                </Link>
              ) : null}
              <CategoryList
                nodes={tree}
                state={state}
                openIds={openIds}
                expandedIds={expandedIds}
                onToggleExpand={toggleExpand}
                categoryCounts={categoryCounts}
                locale={locale}
              />
            </div>
          )
        }]
      : []),
    { id: "price", title: t("price"), icon: CircleDollarSign, defaultOpen: true, content: <PriceFilter key={`${state.min}-${state.max}`} state={state} /> },
    ...(brands.length > 0 ? [{ id: "brand", title: t("brand"), icon: Award, defaultOpen: true, content: <BrandFilter state={state} brands={brands} /> }] : []),
    ...(showSoldOut
      ? [{
          id: "availability",
          title: t("availability"),
          icon: PackageCheck,
          defaultOpen: true,
          content: <Checkbox label={t("inStock")} checked={state.stock === "in"} onChange={() => go(catalogHref(state, { stock: state.stock === "in" ? "all" : "in" }))} />
        }]
      : []),
    ...specs.map((spec) => {
      const rest = Object.fromEntries(Object.entries(state.specs).filter(([key]) => key !== spec.key));
      return {
        id: `spec.${spec.key}`,
        title: spec.name,
        icon: SlidersHorizontal,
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

  return <Accordion items={items} className="border-y-0" />;
}
