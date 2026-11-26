"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { FilterBar, type ActiveFilterPill } from "@/components/store/FilterBar";
import { FlatItemTile } from "@/components/store/FlatItemTile";
import { LoadMoreBar } from "@/components/store/LoadMoreBar";
import { PriceTagRow } from "@/components/store/PriceTagRow";
import { BreadcrumbLine } from "@/components/ui/BreadcrumbLine";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { ChoiceCheckboxRow, ChoiceRow } from "@/components/ui/ChoiceRow";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { useCart } from "@/features/cart/cart-context";
import { localizedName } from "@/lib/localized-name";
import { DEMO_BRANDS, DEMO_CATEGORIES, DEMO_ITEMS, type DemoItem } from "./demo-data";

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
  productHref: (slug: string) => string;
}

const PAGE_STEP = 12;
const VRAM_OPTIONS = [4, 8, 12, 20, 24] as const;

export function CatalogDesign({ initialFilters, homeHref, productHref }: CatalogDesignProps) {
  const locale = useLocale();
  const t = useTranslations("catalog");
  const tk = useTranslations("kitPages.catalog");
  const tc = useTranslations("common.condition");
  const cart = useCart();

  const [categorySlug, setCategorySlug] = useState<string | null>(initialFilters.category ?? null);
  const [condition, setCondition] = useState<"All" | "New" | "Used">("All");
  const [selectedBrands, setSelectedBrands] = useState<string[]>(initialFilters.brand ? [initialFilters.brand] : []);
  const [selectedVram, setSelectedVram] = useState<number[]>([]);
  const [minPrice, setMinPrice] = useState<string>(initialFilters.min ? String(initialFilters.min) : "");
  const [maxPrice, setMaxPrice] = useState<string>(initialFilters.max ? String(initialFilters.max) : "");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"newest" | "price_asc" | "price_desc">("newest");
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  const activeParentCategory = useMemo(
    () =>
      DEMO_CATEGORIES.find(
        (cat) => cat.slug === categorySlug || cat.children.some((sub) => sub.slug === categorySlug)
      ) ?? null,
    [categorySlug]
  );

  const activeCategoryNode = useMemo(() => {
    if (!categorySlug) return null;
    for (const cat of DEMO_CATEGORIES) {
      if (cat.slug === categorySlug) return cat;
      const sub = cat.children.find((child) => child.slug === categorySlug);
      if (sub) return sub;
    }
    return null;
  }, [categorySlug]);

  function toggleBrand(slug: string) {
    setSelectedBrands((prev) => (prev.includes(slug) ? prev.filter((item) => item !== slug) : [...prev, slug]));
    setVisibleCount(PAGE_STEP);
  }

  function toggleVram(gb: number) {
    setSelectedVram((prev) => (prev.includes(gb) ? prev.filter((item) => item !== gb) : [...prev, gb]));
    setVisibleCount(PAGE_STEP);
  }

  function clearAll() {
    setCondition("All");
    setSelectedBrands([]);
    setSelectedVram([]);
    setMinPrice("");
    setMaxPrice("");
    setInStockOnly(false);
    setVisibleCount(PAGE_STEP);
  }

  const filteredItems = useMemo(() => {
    const parsedMin = minPrice.trim() ? Number(minPrice) : null;
    const parsedMax = maxPrice.trim() ? Number(maxPrice) : null;
    const q = initialFilters.query?.trim().toLowerCase() ?? "";

    const matched = DEMO_ITEMS.filter((item) => {
      if (categorySlug) {
        const matchesCat = item.categorySlug === categorySlug || item.subCategorySlug === categorySlug;
        if (!matchesCat) return false;
      }
      if (q && !item.name.toLowerCase().includes(q) && !item.brand.toLowerCase().includes(q)) {
        return false;
      }
      if (condition !== "All" && item.condition !== condition) return false;
      if (selectedBrands.length > 0 && !selectedBrands.includes(item.brandSlug)) return false;
      if (selectedVram.length > 0 && (!item.vramGb || !selectedVram.includes(item.vramGb))) return false;
      if (parsedMin !== null && !Number.isNaN(parsedMin) && item.price < parsedMin) return false;
      if (parsedMax !== null && !Number.isNaN(parsedMax) && item.price > parsedMax) return false;
      if (inStockOnly && item.soldOut) return false;
      return true;
    });

    // `brief.md §4`: Sold-out items stay in lists AFTER available items, greyed with the price struck.
    return matched.sort((a, b) => {
      const soldDiff = Number(Boolean(a.soldOut)) - Number(Boolean(b.soldOut));
      if (soldDiff !== 0) return soldDiff;
      if (sortBy === "price_asc") return a.price - b.price;
      if (sortBy === "price_desc") return b.price - a.price;
      return Number(b.arrivedBucket === "today") - Number(a.arrivedBucket === "today");
    });
  }, [categorySlug, condition, selectedBrands, selectedVram, minPrice, maxPrice, inStockOnly, sortBy, initialFilters.query]);

  const shownItems = filteredItems.slice(0, visibleCount);

  const activePills: ActiveFilterPill[] = [
    ...(condition !== "All"
      ? [{ id: "cond", label: tc(condition), onRemove: () => setCondition("All") }]
      : []),
    ...selectedBrands.map((slug) => ({
      id: `brand-${slug}`,
      label: DEMO_BRANDS.find((b) => b.slug === slug)?.name ?? slug,
      onRemove: () => toggleBrand(slug)
    })),
    ...selectedVram.map((gb) => ({
      id: `vram-${gb}`,
      label: `${gb} GB`,
      onRemove: () => toggleVram(gb)
    })),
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
    ...(inStockOnly
      ? [{ id: "stock", label: t("chips.inStock"), onRemove: () => setInStockOnly(false) }]
      : [])
  ];

  function addItemToCart(item: DemoItem) {
    cart.add({
      kind: "Item",
      code: item.slug,
      modelName: item.name,
      condition: item.condition,
      warrantyLabel: null,
      thumbnailStorageKey: null,
      priceOption: "Alone",
      unitPrice: item.price,
      quantity: 1,
      maxQuantity: Math.max(1, item.stockCount)
    });
  }

  const pageHeading = activeCategoryNode
    ? localizedName(activeCategoryNode, locale)
    : initialFilters.query
      ? t("title.search", { query: initialFilters.query })
      : tk("allTitle");

  const breadcrumbItems = [
    { label: t("home"), href: homeHref },
    ...(activeParentCategory && activeParentCategory.slug !== activeCategoryNode?.slug
      ? [{ label: localizedName(activeParentCategory, locale), href: `${homeHref}&category=${activeParentCategory.slug}` }]
      : []),
    { label: pageHeading }
  ];

  const showVramGroup = !activeParentCategory || activeParentCategory.slug === "gpus";

  return (
    <div className="shell flex flex-col gap-5 py-6 md:py-8">
      <div className="flex flex-col gap-3">
        <BreadcrumbLine items={breadcrumbItems} backHref={homeHref} ariaLabel={t("breadcrumb")} />
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="m-0 type-page-title text-fg">{pageHeading}</h1>
        </div>

        {/* Subcategory / Top-category quick chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          <Chip
            selected={categorySlug === null}
            onClick={() => {
              setCategorySlug(null);
              setVisibleCount(PAGE_STEP);
            }}
          >
            {tk("allSub")}
          </Chip>
          {(activeParentCategory ? [activeParentCategory, ...activeParentCategory.children] : DEMO_CATEGORIES).map((node) => (
            <Chip
              key={node.slug}
              selected={categorySlug === node.slug}
              meta={typeof node.availableCount === "number" ? String(node.availableCount) : undefined}
              onClick={() => {
                setCategorySlug(node.slug);
                setVisibleCount(PAGE_STEP);
              }}
            >
              {localizedName(node, locale)}
            </Chip>
          ))}
        </div>
      </div>

      {/* Top FilterBar (`brief.md §4`: dropdown buttons + inline active pills + count/sort; mobile single "تصفية" full-screen page) */}
      <FilterBar
        groups={[
          {
            id: "condition",
            label: t("filters.condition"),
            activeCount: condition === "All" ? 0 : 1,
            content: (
              <div className="flex flex-col gap-1.5">
                <ChoiceRow label={t("all")} selected={condition === "All"} onSelect={() => setCondition("All")} />
                <ChoiceRow label={tc("New")} selected={condition === "New"} onSelect={() => setCondition("New")} />
                <ChoiceRow label={tc("Used")} selected={condition === "Used"} onSelect={() => setCondition("Used")} />
              </div>
            )
          },
          {
            id: "price",
            label: t("filters.price"),
            activeCount: minPrice || maxPrice ? 1 : 0,
            content: (
              <div className="grid grid-cols-2 gap-2.5">
                <Field label={t("filters.min")} name="cat-min" type="number" step="100" value={minPrice} onChange={setMinPrice} ltr />
                <Field label={t("filters.max")} name="cat-max" type="number" step="100" value={maxPrice} onChange={setMaxPrice} ltr />
              </div>
            )
          },
          {
            id: "brand",
            label: t("filters.brand"),
            activeCount: selectedBrands.length,
            content: (
              <div className="flex max-h-64 flex-col gap-1.5 overflow-y-auto pe-1">
                {DEMO_BRANDS.map((brand) => (
                  <ChoiceCheckboxRow
                    key={brand.slug}
                    label={brand.name}
                    meta={String(brand.count)}
                    selected={selectedBrands.includes(brand.slug)}
                    onChange={() => toggleBrand(brand.slug)}
                  />
                ))}
              </div>
            )
          },
          ...(showVramGroup
            ? [
                {
                  id: "vram",
                  label: tk("vramFilter"),
                  activeCount: selectedVram.length,
                  content: (
                    <div className="flex flex-col gap-1.5">
                      {VRAM_OPTIONS.map((gb) => (
                        <ChoiceCheckboxRow
                          key={gb}
                          label={`${gb} GB`}
                          selected={selectedVram.includes(gb)}
                          onChange={() => toggleVram(gb)}
                        />
                      ))}
                    </div>
                  )
                }
              ]
            : []),
          {
            id: "availability",
            label: t("filters.availability"),
            activeCount: inStockOnly ? 1 : 0,
            content: (
              <ChoiceCheckboxRow
                label={t("filters.inStock")}
                selected={inStockOnly}
                onChange={setInStockOnly}
              />
            )
          }
        ]}
        activePills={activePills}
        onClearAll={clearAll}
        resultCountText={t("resultCount", { count: filteredItems.length })}
        sortLabel={t("sort.label")}
        sortValue={sortBy}
        onSortChange={(next) => setSortBy(next as typeof sortBy)}
        sortOptions={[
          { value: "newest", label: t("sort.newest") },
          { value: "price_asc", label: t("sort.price_asc") },
          { value: "price_desc", label: t("sort.price_desc") }
        ]}
      />

      {/* Product List: Phone = PriceTagRows, Desktop = Boxless FlatItemTile Grid (NO layout switch) */}
      {shownItems.length === 0 ? (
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
        <>
          <div className="flex flex-col lg:hidden">
            {shownItems.map((item) => (
              <PriceTagRow
                key={item.slug}
                href={productHref(item.slug)}
                name={item.name}
                condition={item.condition}
                price={item.price}
                previousPrice={item.previousPrice}
                deal={item.deal}
                soldOut={item.soldOut}
                imageSrc={item.photos[0]}
                onAdd={item.soldOut ? undefined : () => addItemToCart(item)}
              />
            ))}
          </div>

          <div className="hidden grid-cols-4 gap-x-5 gap-y-8 lg:grid">
            {shownItems.map((item) => (
              <FlatItemTile
                key={item.slug}
                href={productHref(item.slug)}
                name={item.name}
                condition={item.condition}
                price={item.price}
                previousPrice={item.previousPrice}
                deal={item.deal}
                soldOut={item.soldOut}
                imageSrc={item.photos[0]}
                onAdd={item.soldOut ? undefined : () => addItemToCart(item)}
              />
            ))}
          </div>

          <LoadMoreBar
            shown={shownItems.length}
            total={filteredItems.length}
            label={tk("loadMore", { shown: shownItems.length, total: filteredItems.length })}
            onLoadMore={() => setVisibleCount((prev) => prev + PAGE_STEP)}
          />
        </>
      )}
    </div>
  );
}
