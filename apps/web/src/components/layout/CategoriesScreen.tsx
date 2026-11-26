"use client";

import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { IconButton } from "@/components/ui/Button";
import { CategoryIcon } from "@/components/ui/category-icon";
import { ChevronStartIcon, CloseIcon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";
import { localizedName } from "@/lib/localized-name";
import type { MenuCategory } from "@/lib/storefront";
import { categoryHref } from "./nav-links";

type CategoryWithOptionalCount = Omit<MenuCategory, "children"> & {
  availableCount?: number | null;
  children: CategoryWithOptionalCount[];
};

/**
 * Full-screen categories list on phone (`brief.md §4`: "Categories open as a full screen list").
 * Shows `availableCount` when present on `CategoryView`, hidden cleanly when absent.
 */
export function CategoriesScreen({
  open,
  onClose,
  categories
}: {
  open: boolean;
  onClose: () => void;
  categories: readonly MenuCategory[];
}) {
  const t = useTranslations("header");
  const tc = useTranslations("common");
  const tf = useTranslations("footer");
  const locale = useLocale();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const typedCategories = categories as readonly CategoryWithOptionalCount[];

  return (
    <dialog
      ref={dialogRef}
      aria-label={t("allCategories")}
      onClose={onClose}
      className="fade-instant fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-canvas p-0 text-fg lg:hidden"
    >
      {open ? (
        <div className="flex h-full flex-col">
          <div className="flex shrink-0 items-center justify-between border-b border-line bg-panel px-4 py-3">
            <b className="type-section-title">{t("allCategories")}</b>
            <IconButton icon={CloseIcon} label={tc("close")} variant="secondary" size="sm" onClick={onClose} />
          </div>

          <nav
            aria-label={t("navLabel")}
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a")) onClose();
            }}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
          >
            <div className="mb-3 flex flex-wrap gap-2 border-b border-line pb-3">
              <Link href="/products" className="inline-flex h-10 items-center rounded-sm bg-blue px-3.5 text-xs font-extrabold text-on-blue">
                {tf("allProducts")}
              </Link>
              <Link href="/builds" className="inline-flex h-10 items-center rounded-sm border border-line-strong bg-panel px-3.5 text-xs font-bold text-fg">
                {t("builds")}
              </Link>
              <Link href="/services" className="inline-flex h-10 items-center rounded-sm border border-line-strong bg-panel px-3.5 text-xs font-bold text-fg">
                {t("services")}
              </Link>
            </div>

            <ul className="m-0 flex list-none flex-col p-0">
              {typedCategories.map((category) => {
                const count = typeof category.availableCount === "number" ? category.availableCount : null;
                return (
                  <li key={category.slug} className="border-b border-line py-2.5">
                    <Link href={categoryHref(category.slug)} className="flex min-h-10 items-center gap-3 text-sm font-extrabold text-fg">
                      <span aria-hidden="true" className="text-blue-text">
                        <CategoryIcon slug={category.slug} icon={category.icon} size={18} />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{localizedName(category, locale)}</span>
                      {count !== null ? <span className="price-num shrink-0 text-xs font-bold text-muted">{count}</span> : null}
                      <span aria-hidden="true" className="flex text-muted ltr:-scale-x-100">
                        <ChevronStartIcon size={15} />
                      </span>
                    </Link>

                    {category.children.length > 0 ? (
                      <ul className="m-0 mt-1.5 flex list-none flex-wrap gap-x-4 gap-y-1.5 ps-7 p-0">
                        {category.children.map((child) => {
                          const subCount = typeof child.availableCount === "number" ? child.availableCount : null;
                          return (
                            <li key={child.slug}>
                              <Link href={categoryHref(child.slug)} className="inline-flex items-baseline gap-1 text-xs font-semibold text-muted hover:text-fg">
                                <span>{localizedName(child, locale)}</span>
                                {subCount !== null ? <span className="price-num text-[11px]">({subCount})</span> : null}
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      ) : null}
    </dialog>
  );
}
