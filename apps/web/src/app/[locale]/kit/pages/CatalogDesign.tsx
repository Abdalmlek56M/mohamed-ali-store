"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { FilterOption, FilterSection } from "@/components/store/FilterSection";
import { PageNumbers } from "@/components/store/PageNumbers";
import { BreadcrumbLine } from "@/components/ui/BreadcrumbLine";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { FilterIcon } from "@/components/ui/icons";
import { Select } from "@/components/ui/Select";
import { Sheet } from "@/components/ui/Sheet";
import { localizedName } from "@/lib/localized-name";
import { DEMO_BRANDS, DEMO_CATEGORIES, DEMO_ITEMS } from "./demo-data";
import { DemoProductCard } from "./DemoProductCard";

export interface CatalogInitialFilters {
  category?: string | null;
  brand?: string | null;
  min?: number | null;
  max?: number | null;
  query?: string | null;
}

export interface CatalogDesignProps {
  initialFilters: CatalogInitialFilters;
  homeHref: string;
  catalogHref: (category?: string) => string;
  productHref: (slug: string) => string;
}

type SortKey = "newest" | "price_asc" | "price_desc";
type ConditionFilter = "All" | "New" | "Used";

const PAGE_SIZE = 12;
const VRAM_OPTIONS = [4, 8, 12, 20, 24] as const;
const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 xl:grid-cols-4 wide:grid-cols-5 ultra:grid-cols-6";

/**
 * Catalog (`brief.md §4`): full width with the filter sidebar on desktop (category tree, condition, price, brand, VRAM, availability;
 * collapsible groups with counts and "مسح الكل"), a top bar with the title, count, sort and active chips, a product card grid and numbered
 * pages. On a phone "تصفية" opens the same filters in a drawer.
 */
export function CatalogDesign({ initialFilters, homeHref, catalogHref, productHref }: CatalogDesignProps) {
  const locale = useLocale();
  const t = useTranslations("catalog");
  const tk = useTranslations("kitPages.catalog");
  const tc = useTranslations("common.condition");
  const tCommon = useTranslations("common");

  const [categorySlug, setCategorySlug] = useState<string | null>(initialFilters.category ?? null);
  const [condition, setCondition] = useState<ConditionFilter>("All");
  const [selectedBrands, setSelectedBrands] = useState<string[]>(initialFilters.brand ? [initialFilters.brand] : []);
  const [selectedVram, setSelectedVram] = useState<number[]>([]);
  const [minPrice, setMinPrice] = useState(initialFilters.min ? String(initialFilters.min) : "");
  const [maxPrice, setMaxPrice] = useState(initialFilters.max ? String(initialFilters.max) : "");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [page, setPage] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const activeParent = useMemo(
    () => DEMO_CATEGORIES.find((cat) => cat.slug === categorySlug || cat.children.some((sub) => sub.slug === categorySlug)) ?? null,
    [categorySlug]
  );
  const activeNode = useMemo(() => {
    if (!categorySlug) return null;
    for (const cat of DEMO_CATEGORIES) {
      if (cat.slug === categorySlug) return cat;
      const sub = cat.children.find((child) => child.slug === categorySlug);
      if (sub) return sub;
    }
    return null;
  }, [categorySlug]);

  function change<T>(setter: (value: T) => void, value: T) {
    setter(value);
    setPage(1);
  }

  function toggle<T>(setter: (update: (current: T[]) => T[]) => void, value: T) {
    setter((current) => (current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value]));
    setPage(1);
  }

  function clearAll() {
    setCategorySlug(null);
    setCondition("All");
    setSelectedBrands([]);
    setSelectedVram([]);
    setMinPrice("");
    setMaxPrice("");
    setInStockOnly(false);
    setPage(1);
  }

  const inCategory = useMemo(
    () => DEMO_ITEMS.filter((item) => !categorySlug || item.categorySlug === categorySlug || item.subCategorySlug === categorySlug),
    [categorySlug]
  );

  const filtered = useMemo(() => {
    const min = minPrice.trim() ? Number(minPrice) : null;
    const max = maxPrice.trim() ? Number(maxPrice) : null;
    const q = initialFilters.query?.trim().toLowerCase() ?? "";
    const matched = inCategory.filter((item) => {
      if (q && !item.name.toLowerCase().includes(q) && !item.brand.toLowerCase().includes(q)) return false;
      if (condition !== "All" && item.condition !== condition) return false;
      if (selectedBrands.length > 0 && !selectedBrands.includes(item.brandSlug)) return false;
      if (selectedVram.length > 0 && (!item.vramGb || !selectedVram.includes(item.vramGb))) return false;
      if (min !== null && !Number.isNaN(min) && item.price < min) return false;
      if (max !== null && !Number.isNaN(max) && item.price > max) return false;
      if (inStockOnly && item.soldOut) return false;
      return true;
    });
    // Sold-out items stay in lists after the available ones (`brief.md §4`).
    return matched.sort((a, b) => {
      const sold = Number(Boolean(a.soldOut)) - Number(Boolean(b.soldOut));
      if (sold !== 0) return sold;
      if (sortBy === "price_asc") return a.price - b.price;
      if (sortBy === "price_desc") return b.price - a.price;
      return Number(b.arrivedBucket === "today") - Number(a.arrivedBucket === "today");
    });
  }, [inCategory, condition, selectedBrands, selectedVram, minPrice, maxPrice, inStockOnly, sortBy, initialFilters.query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const shown = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const chips: { id: string; label: string; onRemove: () => void }[] = [
    ...(condition !== "All" ? [{ id: "cond", label: tc(condition), onRemove: () => setCondition("All") }] : []),
    ...selectedBrands.map((slug) => ({
      id: `brand-${slug}`,
      label: DEMO_BRANDS.find((brand) => brand.slug === slug)?.name ?? slug,
      onRemove: () => toggle(setSelectedBrands, slug)
    })),
    ...selectedVram.map((gb) => ({ id: `vram-${gb}`, label: `${gb} GB`, onRemove: () => toggle(setSelectedVram, gb) })),
    ...(minPrice || maxPrice
      ? [
          {
            id: "price",
            label:
              minPrice && maxPrice
                ? t("chips.priceBetween", { min: minPrice, max: maxPrice })
                : minPrice
                  ? t("chips.priceFrom", { min: minPrice })
                  : t("chips.priceTo", { max: maxPrice }),
            onRemove: () => {
              setMinPrice("");
              setMaxPrice("");
            }
          }
        ]
      : []),
    ...(inStockOnly ? [{ id: "stock", label: t("chips.inStock"), onRemove: () => setInStockOnly(false) }] : [])
  ];
  const activeCount = chips.length + (categorySlug ? 1 : 0);

  const heading = activeNode ? localizedName(activeNode, locale) : initialFilters.query ? t("title.search", { query: initialFilters.query }) : tk("allTitle");
  const showVram = !activeParent || activeParent.slug === "gpus";
  const countOf = (predicate: (item: (typeof DEMO_ITEMS)[number]) => boolean) => inCategory.filter(predicate).length;

  const filters: ReactNode = (
    <div className="flex flex-col">
      <FilterSection title={t("filters.category")} activeCount={categorySlug ? 1 : 0}>
        <FilterOption label={t("all")} count={DEMO_ITEMS.length} checked={categorySlug === null} onChange={() => change(setCategorySlug, null)} />
        {DEMO_CATEGORIES.map((cat) => {
          const open = activeParent?.slug === cat.slug;
          return (
            <div key={cat.slug} className="flex flex-col">
              <FilterOption
                label={localizedName(cat, locale)}
                count={DEMO_ITEMS.filter((item) => item.categorySlug === cat.slug).length}
                checked={categorySlug === cat.slug}
                onChange={() => change(setCategorySlug, cat.slug)}
              />
              {open
                ? cat.children.map((sub) => (
                    <FilterOption
                      key={sub.slug}
                      indent
                      label={localizedName(sub, locale)}
                      count={DEMO_ITEMS.filter((item) => item.subCategorySlug === sub.slug).length}
                      checked={categorySlug === sub.slug}
                      onChange={() => change(setCategorySlug, sub.slug)}
                    />
                  ))
                : null}
            </div>
          );
        })}
      </FilterSection>

      <FilterSection title={t("filters.condition")} activeCount={condition === "All" ? 0 : 1}>
        <FilterOption label={t("all")} count={inCategory.length} checked={condition === "All"} onChange={() => change(setCondition, "All")} />
        <FilterOption label={tc("New")} count={countOf((item) => item.condition === "New")} checked={condition === "New"} onChange={() => change(setCondition, "New")} />
        <FilterOption label={tc("Used")} count={countOf((item) => item.condition === "Used")} checked={condition === "Used"} onChange={() => change(setCondition, "Used")} />
      </FilterSection>

      <FilterSection title={t("filters.price")} activeCount={minPrice || maxPrice ? 1 : 0}>
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <Field label={t("filters.min")} name="cat-min" type="number" step="100" value={minPrice} onChange={(value) => change(setMinPrice, value)} ltr />
          <Field label={t("filters.max")} name="cat-max" type="number" step="100" value={maxPrice} onChange={(value) => change(setMaxPrice, value)} ltr />
        </div>
      </FilterSection>

      <FilterSection title={t("filters.brand")} activeCount={selectedBrands.length}>
        <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto pe-1">
          {DEMO_BRANDS.map((brand) => (
            <FilterOption key={brand.slug} label={brand.name} count={brand.count} checked={selectedBrands.includes(brand.slug)} onChange={() => toggle(setSelectedBrands, brand.slug)} />
          ))}
        </div>
      </FilterSection>

      {showVram ? (
        <FilterSection title={tk("vramFilter")} activeCount={selectedVram.length} defaultOpen={false}>
          {VRAM_OPTIONS.map((gb) => (
            <FilterOption key={gb} label={`${gb} GB`} count={countOf((item) => item.vramGb === gb)} checked={selectedVram.includes(gb)} onChange={() => toggle(setSelectedVram, gb)} />
          ))}
        </FilterSection>
      ) : null}

      <FilterSection title={t("filters.availability")} activeCount={inStockOnly ? 1 : 0}>
        <FilterOption label={t("filters.inStock")} count={countOf((item) => !item.soldOut)} checked={inStockOnly} onChange={() => change(setInStockOnly, !inStockOnly)} />
      </FilterSection>
    </div>
  );

  const quickCategories = activeParent ? [activeParent, ...activeParent.children] : DEMO_CATEGORIES;

  return (
    <div className="shell flex flex-col gap-5 py-5 md:py-7">
      <BreadcrumbLine
        backHref={homeHref}
        ariaLabel={t("breadcrumb")}
        items={[
          { label: t("home"), href: homeHref },
          ...(activeParent && activeParent.slug !== activeNode?.slug ? [{ label: localizedName(activeParent, locale), href: catalogHref(activeParent.slug) }] : []),
          { label: heading }
        ]}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[16.5rem_minmax(0,1fr)] xl:grid-cols-[17.5rem_minmax(0,1fr)] xl:gap-8">
        <aside aria-label={t("filters.panelLabel")} className="sticky top-16 hidden max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain rounded-md border border-line bg-panel px-4 lg:block">
          <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line">
            <b className="type-section-title">{t("filters.title")}</b>
            {activeCount > 0 ? (
              <button type="button" onClick={clearAll} className="text-xs font-extrabold text-blue-text decoration-2 underline-offset-4 hover:underline">
                {tk("clearAll")}
              </button>
            ) : null}
          </div>
          {filters}
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="m-0 type-page-title text-fg">{heading}</h1>
              <span className="type-label">{t("resultCount", { count: filtered.length })}</span>
            </div>
            <div className="flex items-end gap-2.5">
              <Button variant="secondary" icon={FilterIcon} className="lg:hidden" onClick={() => setDrawerOpen(true)}>
                {t("filters.open")}
                {activeCount > 0 ? <span className="price-num text-blue-text">{activeCount}</span> : null}
              </Button>
              <div className="w-44 sm:w-52">
                <Select<SortKey>
                  label={t("sort.label")}
                  labelClassName="sr-only"
                  name="cat-sort"
                  value={sortBy}
                  onChange={(next) => change(setSortBy, next)}
                  options={[
                    { value: "newest", label: t("sort.newest") },
                    { value: "price_asc", label: t("sort.price_asc") },
                    { value: "price_desc", label: t("sort.price_desc") }
                  ]}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
            {quickCategories.map((node) => (
              <Chip key={node.slug} selected={categorySlug === node.slug} meta={typeof node.availableCount === "number" ? String(node.availableCount) : undefined} onClick={() => change(setCategorySlug, node.slug)}>
                {localizedName(node, locale)}
              </Chip>
            ))}
          </div>

          {chips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {chips.map((chip) => (
                <Chip key={chip.id} selected onRemove={chip.onRemove} removeLabel={t("chips.remove", { label: chip.label })}>
                  {chip.label}
                </Chip>
              ))}
              <button type="button" onClick={clearAll} className="px-1 text-xs font-extrabold text-blue-text decoration-2 underline-offset-4 hover:underline">
                {tk("clearAll")}
              </button>
            </div>
          ) : null}

          {shown.length === 0 ? (
            <EmptyState
              title={t("empty.title")}
              help={t("empty.body")}
              action={
                <Button variant="secondary" size="sm" onClick={clearAll}>
                  {t("empty.clear")}
                </Button>
              }
            />
          ) : (
            <div className={GRID}>
              {shown.map((item) => (
                <DemoProductCard key={item.slug} item={item} productHref={productHref} />
              ))}
            </div>
          )}

          <PageNumbers
            className="pt-4"
            page={safePage}
            pageCount={pageCount}
            onChange={(next) => {
              setPage(next);
              window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
            }}
            label={t("pagination.label")}
            previousLabel={tk("previousPage")}
            nextLabel={tk("nextPage")}
            pageLabel={(number) => t("pagination.page", { page: number })}
          />
        </div>
      </div>

      <Sheet
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        label={t("filters.title")}
        title={t("filters.title")}
        closeLabel={tCommon("close")}
        edge="start"
        fullHeight
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={clearAll}>
              {tk("clearAll")}
            </Button>
            <Button variant="primary" onClick={() => setDrawerOpen(false)}>
              {tk("showResults", { count: filtered.length })}
            </Button>
          </div>
        }
      >
        <div className="px-4">{filters}</div>
      </Sheet>
    </div>
  );
}
