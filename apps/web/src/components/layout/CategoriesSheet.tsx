"use client";

import { useLocale, useTranslations } from "next-intl";
import { CategoryIcon } from "@/components/ui/category-icon";
import { ChevronStartIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/Sheet";
import { Link } from "@/i18n/navigation";
import { localizedName } from "@/lib/localized-name";
import type { MenuCategory } from "@/lib/storefront";
import { categoryHref } from "./nav-links";

interface CategoriesSheetProps {
  open: boolean;
  onClose: () => void;
  categories: MenuCategory[];
}

/**
 * Full-height categories sheet on mobile (`brief.md §4`: "Categories open as a full-height sheet on phone").
 * Tapping any category or subcategory navigates straight to the filtered catalog and closes the sheet.
 */
export function CategoriesSheet({ open, onClose, categories }: CategoriesSheetProps) {
  const t = useTranslations("header");
  const tc = useTranslations("common");
  const tf = useTranslations("footer");
  const locale = useLocale();

  return (
    <Sheet open={open} onClose={onClose} label={t("allCategories")} title={t("allCategories")} closeLabel={tc("close")} edge="start" fullHeight wide>
      <nav
        aria-label={t("navLabel")}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) onClose();
        }}
        className="flex flex-col gap-3 p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
      >
        <Link
          href="/products"
          className="press flex min-h-12 items-center justify-between rounded-md border border-blue/40 bg-blue-soft px-4 text-sm font-extrabold text-fg"
        >
          <span>{tf("allProducts")}</span>
          <span aria-hidden="true" className="flex text-blue-text ltr:-scale-x-100">
            <ChevronStartIcon size={16} />
          </span>
        </Link>

        <div className="grid grid-cols-2 gap-2">
          <Link
            href="/products?condition=New"
            className="press flex min-h-11 items-center justify-center rounded-sm border border-line-strong bg-panel-raised px-3 text-sm font-bold text-fg"
          >
            {t("new")}
          </Link>
          <Link
            href="/products?condition=Used"
            className="press flex min-h-11 items-center justify-center rounded-sm border border-line-strong bg-panel-raised px-3 text-sm font-bold text-fg"
          >
            {t("used")}
          </Link>
        </div>

        {categories.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {categories.map((category) => (
              <li key={category.slug} className="rounded-md border border-line bg-panel-raised/60 p-3">
                <Link href={categoryHref(category.slug)} className="flex min-h-10 items-center gap-3 text-sm font-extrabold text-fg">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-sm border border-line-strong bg-panel text-blue-text">
                    <CategoryIcon slug={category.slug} icon={category.icon} size={18} />
                  </span>
                  <span className="min-w-0 flex-1">{localizedName(category, locale)}</span>
                  <span aria-hidden="true" className="flex text-muted ltr:-scale-x-100">
                    <ChevronStartIcon size={16} />
                  </span>
                </Link>
                {category.children.length > 0 ? (
                  <ul className="m-0 mt-2.5 flex list-none flex-wrap gap-1.5 border-t border-line pt-2.5 ps-0">
                    {category.children.map((child) => (
                      <li key={child.slug}>
                        <Link
                          href={categoryHref(child.slug)}
                          className="press inline-flex min-h-9 items-center rounded-sm border border-line-strong bg-panel px-2.5 text-xs font-bold text-fg hover:border-blue"
                        >
                          {localizedName(child, locale)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-1 grid grid-cols-2 gap-2 border-t border-line pt-3">
          <Link
            href="/builds"
            className="press flex min-h-11 items-center justify-center rounded-sm border border-line-strong bg-panel px-3 text-sm font-bold text-fg"
          >
            {t("builds")}
          </Link>
          <Link
            href="/services"
            className="press flex min-h-11 items-center justify-center rounded-sm border border-line-strong bg-panel px-3 text-sm font-bold text-blue-text"
          >
            {t("services")}
          </Link>
        </div>
      </nav>
    </Sheet>
  );
}
