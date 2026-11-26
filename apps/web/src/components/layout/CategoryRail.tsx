"use client";

import { Suspense, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CategoryIcon } from "@/components/ui/category-icon";
import { CaseIcon, ChevronStartIcon, CpuIcon, GridIcon, WrenchIcon } from "@/components/ui/icons";
import { Link, usePathname } from "@/i18n/navigation";
import { localizedName } from "@/lib/localized-name";
import type { MenuCategory } from "@/lib/storefront";
import { categoryHref } from "./nav-links";

const RAIL_STORAGE_KEY = "mas.railCollapsed";
const WIDE_QUERY = "(min-width: 1280px)";

function subscribeWide(onChange: () => void) {
  const list = window.matchMedia(WIDE_QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

function readWide() {
  return window.matchMedia(WIDE_QUERY).matches;
}

/** The rail starts expanded only on wide screens; a saved choice always wins. */
function useWideScreen() {
  return useSyncExternalStore(subscribeWide, readWide, () => true);
}

type CategoryWithOptionalCount = MenuCategory & { availableCount?: number | null };

function RailLinks({
  categories,
  collapsed,
  allProductsHref = "/products",
  getCategoryHref = categoryHref,
  activeSlugOverride
}: {
  categories: readonly CategoryWithOptionalCount[];
  collapsed: boolean;
  allProductsHref?: string;
  getCategoryHref?: (slug: string) => string;
  activeSlugOverride?: string | null;
}) {
  const t = useTranslations("header");
  const tf = useTranslations("footer");
  const locale = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeCategorySlug =
    activeSlugOverride !== undefined ? activeSlugOverride : pathname === "/products" ? searchParams.get("category") : null;
  const isAllProducts =
    activeSlugOverride !== undefined ? activeSlugOverride === "" : pathname === "/products" && !activeCategorySlug;

  const rowClass = (active: boolean) =>
    `tip flex min-h-10 items-center gap-2.5 px-3 text-[13px] transition-colors duration-150 ${
      collapsed ? "justify-center px-0" : ""
    } ${
      active
        ? "border-s-2 border-blue bg-panel-raised font-extrabold text-fg"
        : "border-s-2 border-transparent font-semibold text-muted hover:bg-panel-raised/60 hover:text-fg"
    }`;

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto overscroll-contain py-1.5">
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        <li>
          <Link
            href={allProductsHref}
            aria-current={isAllProducts ? "page" : undefined}
            aria-label={collapsed ? tf("allProducts") : undefined}
            data-tip={collapsed ? tf("allProducts") : undefined}
            className={rowClass(isAllProducts)}
          >
            <span aria-hidden="true" className={isAllProducts ? "text-blue-text" : "text-muted"}>
              <GridIcon size={18} />
            </span>
            {collapsed ? null : <span className="min-w-0 flex-1 truncate">{tf("allProducts")}</span>}
          </Link>
        </li>

        {categories.map((category) => {
          const active = activeCategorySlug === category.slug;
          const label = localizedName(category, locale);
          const count = typeof category.availableCount === "number" ? category.availableCount : null;
          return (
            <li key={category.slug}>
              <Link
                href={getCategoryHref(category.slug)}
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? label : undefined}
                data-tip={collapsed ? label : undefined}
                className={rowClass(active)}
              >
                <span aria-hidden="true" className={active ? "text-blue-text" : "text-muted"}>
                  <CategoryIcon slug={category.slug} icon={category.icon} size={18} />
                </span>
                {collapsed ? null : (
                  <>
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {count !== null ? (
                      <span className="price-num shrink-0 text-xs font-bold text-muted">{count}</span>
                    ) : null}
                  </>
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      <ul className="m-0 mt-2 flex list-none flex-col gap-0.5 border-t border-line pt-2 p-0">
        <li>
          <Link
            href="/builds"
            aria-current={pathname.startsWith("/builds") ? "page" : undefined}
            aria-label={collapsed ? t("builds") : undefined}
            data-tip={collapsed ? t("builds") : undefined}
            className={rowClass(pathname.startsWith("/builds"))}
          >
            <span aria-hidden="true"><CaseIcon size={18} /></span>
            {collapsed ? null : <span className="truncate">{t("builds")}</span>}
          </Link>
        </li>
        <li>
          <Link
            href="/builder"
            aria-current={pathname.startsWith("/builder") ? "page" : undefined}
            aria-label={collapsed ? t("builder") : undefined}
            data-tip={collapsed ? t("builder") : undefined}
            className={rowClass(pathname.startsWith("/builder"))}
          >
            <span aria-hidden="true"><CpuIcon size={18} /></span>
            {collapsed ? null : <span className="truncate">{t("builder")}</span>}
          </Link>
        </li>
        <li>
          <Link
            href="/services"
            aria-current={pathname.startsWith("/services") ? "page" : undefined}
            aria-label={collapsed ? t("services") : undefined}
            data-tip={collapsed ? t("services") : undefined}
            className={rowClass(pathname.startsWith("/services"))}
          >
            <span aria-hidden="true"><WrenchIcon size={18} /></span>
            {collapsed ? null : <span className="truncate">{t("services")}</span>}
          </Link>
        </li>
      </ul>
    </div>
  );
}

/**
 * Fixed start-side Category Rail on desktop ≥ 1024px (`brief.md §4`):
 * Vertical list of top categories (with `availableCount` when present on `CategoryView`), marks the active category, and collapses to icons.
 */
export function CategoryRail({
  categories,
  allProductsHref,
  getCategoryHref,
  activeSlugOverride
}: {
  categories: readonly MenuCategory[];
  allProductsHref?: string;
  getCategoryHref?: (slug: string) => string;
  activeSlugOverride?: string | null;
}) {
  const t = useTranslations("header");
  const wide = useWideScreen();
  const [saved, setSaved] = useState<boolean | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const value = window.localStorage.getItem(RAIL_STORAGE_KEY);
      return value === null ? null : value === "1";
    } catch {
      return null;
    }
  });
  const collapsed = saved ?? !wide;

  function toggle() {
    const next = !collapsed;
    setSaved(next);
    try {
      window.localStorage.setItem(RAIL_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage errors.
    }
  }

  return (
    <aside
      aria-label={t("navLabel")}
      className={`sticky top-14 hidden h-[calc(100dvh-3.5rem)] shrink-0 flex-col border-e border-line bg-panel lg:flex ${
        collapsed ? "w-14" : "w-[220px]"
      }`}
    >
      <div className={`flex h-10 shrink-0 items-center border-b border-line px-3 ${collapsed ? "justify-center px-0" : "justify-between"}`}>
        {collapsed ? null : <span className="text-xs font-extrabold text-muted">{t("navLabel")}</span>}
        <button
          type="button"
          aria-label={collapsed ? t("expandRail") : t("collapseRail")}
          data-tip={collapsed ? t("expandRail") : t("collapseRail")}
          onClick={toggle}
          className="tip inline-flex size-8 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-panel-raised hover:text-fg"
        >
          <span aria-hidden="true" className={`flex ${collapsed ? "ltr:-scale-x-100" : "rtl:-scale-x-100"}`}>
            <ChevronStartIcon size={16} />
          </span>
        </button>
      </div>

      <Suspense fallback={null}>
        <RailLinks
          categories={categories}
          collapsed={collapsed}
          allProductsHref={allProductsHref}
          getCategoryHref={getCategoryHref}
          activeSlugOverride={activeSlugOverride}
        />
      </Suspense>
    </aside>
  );
}
