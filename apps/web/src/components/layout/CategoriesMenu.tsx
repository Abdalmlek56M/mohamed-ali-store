"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CategoryIcon } from "@/components/ui/category-icon";
import { ChevronDownIcon, ChevronStartIcon, ImagePlaceholderIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { Link } from "@/i18n/navigation";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import { localizedName } from "@/lib/localized-name";
import { mediaUrl } from "@/lib/media";
import { cardPrice } from "@/features/product/price-options";
import { productPath } from "@/lib/seo/urls";
import type { MenuCategory } from "@/lib/storefront";
import { conditionLinks } from "./mega-menu-rules";
import { categoryHref } from "./nav-links";
import { useCategoryStock, type CategoryStock } from "./use-category-stock";

function FeaturedItems({ stock, onPick }: { stock: CategoryStock | null | undefined; onPick: () => void }) {
  const t = useTranslations("header");
  if (stock === null || stock?.items.length === 0) return null;

  return (
    <div className="mt-auto flex flex-col gap-2.5 border-t border-line pt-4">
      <h3 className="m-0 type-label font-bold">{t("megaLatest")}</h3>
      <ul className="m-0 grid list-none grid-cols-3 gap-3 p-0">
        {stock === undefined
          ? [0, 1, 2].map((index) => <li key={index} aria-hidden="true" className="aspect-[4/5] animate-pulse rounded-sm bg-panel-raised" />)
          : stock.items.map((item) => (
              <li key={item.code} className="flex">
                <Link
                  href={productPath(item.slug)}
                  onClick={onPick}
                  className="press group flex w-full flex-col overflow-hidden rounded-sm border border-line bg-canvas transition-colors hover:border-blue"
                >
                  <span className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-panel-raised text-muted">
                    {item.thumbnailStorageKey ? (
                      // eslint-disable-next-line @next/next/no-img-element -- media is served by the API through the same-origin rewrite
                      <img
                        src={mediaUrl(item.thumbnailStorageKey)}
                        alt=""
                        width={200}
                        height={150}
                        loading="lazy"
                        className="product-photo h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]"
                      />
                    ) : (
                      <ImagePlaceholderIcon />
                    )}
                  </span>
                  <span className="flex flex-1 flex-col gap-1.5 p-2.5">
                    <span dir="ltr" className="line-clamp-2 text-start text-xs font-bold leading-snug text-fg [unicode-bidi:isolate]">
                      {item.modelName}
                    </span>
                    <Price amount={cardPrice(item)} size="sm" tone="deal" className="mt-auto" />
                  </span>
                </Link>
              </li>
            ))}
      </ul>
    </div>
  );
}

const OPEN_DELAY = 90;
const CLOSE_DELAY = 220;

/**
 * Desktop two-column categories panel (`brief.md §4`: "Categories open as ... a two-column panel on desktop").
 * Column 1: main categories with 2px icons. Column 2: subcategories, new/used shortcuts, and newest items.
 */
export function CategoriesMenu({ categories }: { categories: MenuCategory[] }) {
  const t = useTranslations("header");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const close = () => {
    clearTimer();
    setOpen(false);
  };
  useDismiss(ref, open, close);
  useEffect(() => clearTimer, []);

  const active = categories.find((category) => category.slug === activeSlug) ?? categories[0];
  const stock = useCategoryStock(active?.id ?? "", open && active !== undefined);
  if (!active) return null;
  const links = conditionLinks(stock?.counts ?? null);

  const later = (action: () => void, delay: number) => {
    clearTimer();
    timer.current = setTimeout(action, delay);
  };
  const onEnter = (event: PointerEvent) => {
    if (event.pointerType === "mouse") later(() => setOpen(true), OPEN_DELAY);
  };
  const onLeave = (event: PointerEvent) => {
    if (event.pointerType === "mouse") later(() => setOpen(false), CLOSE_DELAY);
  };

  return (
    <div ref={ref} onPointerEnter={onEnter} onPointerLeave={onLeave} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="categories-panel"
        onClick={() => {
          clearTimer();
          setOpen((value) => !value);
        }}
        className="press flex min-h-11 items-center gap-1.5 rounded-sm border border-line-strong bg-panel-raised px-3.5 text-sm font-bold text-fg transition-colors hover:border-blue aria-expanded:border-blue"
      >
        {t("allCategories")}
        <span className="transition-transform duration-150 [[aria-expanded=true]>&]:rotate-180">
          <ChevronDownIcon size={16} />
        </span>
      </button>
      {open ? (
        <div
          id="categories-panel"
          className="mega-in absolute start-0 top-full z-30 mt-2 w-[min(820px,calc(100vw-48px))] rounded-lg border border-line-strong bg-panel text-fg"
        >
          <div className="grid grid-cols-[240px_minmax(0,1fr)] gap-6 p-4">
            <ul className="m-0 flex max-h-[min(64vh,460px)] list-none flex-col gap-1 overflow-y-auto overscroll-contain border-e border-line p-0 pe-4">
              {categories.map((category) => {
                const current = category.slug === active.slug;
                return (
                  <li key={category.slug}>
                    <Link
                      href={categoryHref(category.slug)}
                      onClick={close}
                      onPointerEnter={() => setActiveSlug(category.slug)}
                      onFocus={() => setActiveSlug(category.slug)}
                      aria-current={current ? "true" : undefined}
                      className={`group flex min-h-11 items-center gap-3 rounded-sm px-2.5 text-sm font-bold transition-colors ${
                        current ? "bg-blue-soft text-fg" : "text-muted hover:bg-panel-raised hover:text-fg"
                      }`}
                    >
                      <span
                        className={`flex size-8 shrink-0 items-center justify-center rounded-sm transition-colors ${
                          current ? "bg-blue text-on-blue" : "bg-panel-raised text-blue-text"
                        }`}
                      >
                        <CategoryIcon slug={category.slug} icon={category.icon} size={17} />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{localizedName(category, locale)}</span>
                      {category.children.length > 0 ? (
                        <span aria-hidden="true" className={`flex transition-opacity ltr:-scale-x-100 ${current ? "text-blue-text opacity-100" : "opacity-0"}`}>
                          <ChevronStartIcon size={16} />
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div key={active.slug} className="mega-pane flex min-w-0 flex-col gap-4 py-1">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="m-0 type-section-title">{localizedName(active, locale)}</h2>
                <Link
                  href={categoryHref(active.slug)}
                  onClick={close}
                  className="press inline-flex min-h-9 items-center gap-1.5 rounded-sm border border-line-strong px-3 text-[13px] font-bold text-fg transition-colors hover:border-blue hover:text-blue-text"
                >
                  {t("seeAll", { name: localizedName(active, locale) })}
                  <span aria-hidden="true" className="flex ltr:-scale-x-100">
                    <ChevronStartIcon size={16} />
                  </span>
                </Link>
              </div>
              {links.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {links.map((condition) => (
                    <Link
                      key={condition}
                      href={`${categoryHref(active.slug)}&condition=${condition}`}
                      onClick={close}
                      className="press flex min-h-10 flex-1 basis-[150px] items-center justify-between gap-2 rounded-sm border border-blue/40 bg-blue-soft px-3 text-sm font-bold text-blue-text transition-colors hover:border-blue"
                    >
                      {t(condition === "New" ? "conditionNew" : "conditionUsed", { name: localizedName(active, locale) })}
                      <span aria-hidden="true" className="flex ltr:-scale-x-100">
                        <ChevronStartIcon size={16} />
                      </span>
                    </Link>
                  ))}
                </div>
              ) : null}
              {active.children.length > 0 ? (
                <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2 p-0">
                  {active.children.map((child) => (
                    <li key={child.slug}>
                      <Link
                        href={categoryHref(child.slug)}
                        onClick={close}
                        className="press flex min-h-11 flex-col justify-center gap-0.5 rounded-sm border border-line bg-canvas px-3 py-2 transition-colors hover:border-blue hover:bg-panel-raised"
                      >
                        <b className="text-sm text-fg">{localizedName(child, locale)}</b>
                        {child.children.length > 0 ? (
                          <span className="truncate text-xs text-muted">
                            {child.children.map((grandchild) => localizedName(grandchild, locale)).join(" · ")}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              <FeaturedItems stock={stock} onPick={close} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
