"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CategoryIcon } from "@/components/ui/category-icon";
import { ArrowEndIcon, ChevronStartIcon, TagIcon } from "@/components/ui/icons";
import { Link } from "@/i18n/navigation";
import { localizedName } from "@/lib/localized-name";
import type { MenuCategory } from "@/lib/storefront";

type MenuNode = Omit<MenuCategory, "children"> & { availableCount?: number | null; children: MenuNode[] };

export interface MegaMenuProps {
  categories: readonly MenuCategory[];
  getCategoryHref: (slug: string) => string;
  allProductsHref: string;
  bundlesHref: string;
  onNavigate: () => void;
}

const join = (href: string, query: string) => `${href}${href.includes("?") ? "&" : "?"}${query}`;

/**
 * "كل الأقسام" mega menu (`brief.md §4`): top categories with icons and counts on the start side, the sub-categories of the
 * hovered or focused one with its new / used links in the middle, and one featured offer at the end.
 */
export function MegaMenu({ categories, getCategoryHref, allProductsHref, bundlesHref, onNavigate }: MegaMenuProps) {
  const t = useTranslations("header.mega");
  const tc = useTranslations("common.condition");
  const locale = useLocale();
  const nodes = categories as readonly MenuNode[];
  const [activeSlug, setActiveSlug] = useState(nodes[0]?.slug ?? "");
  const active = nodes.find((node) => node.slug === activeSlug) ?? nodes[0];

  return (
    <div className="pop-down absolute inset-x-0 top-full z-50 border-b border-t-2 border-b-line-strong border-t-blue bg-panel text-fg shadow-[0_24px_40px_-24px_rgba(0,0,0,0.7)]">
      <div className="shell grid grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_19rem]">
        <ul className="m-0 flex max-h-[28rem] list-none flex-col overflow-y-auto border-e border-line p-0 py-2 pe-2">
          {nodes.map((node) => {
            const isActive = node.slug === active?.slug;
            return (
              <li key={node.slug}>
                <Link
                  href={getCategoryHref(node.slug)}
                  onClick={onNavigate}
                  onMouseEnter={() => setActiveSlug(node.slug)}
                  onFocus={() => setActiveSlug(node.slug)}
                  className={`flex min-h-11 items-center gap-3 rounded-sm px-3 text-sm no-underline transition-colors duration-150 ${
                    isActive ? "bg-blue-soft font-extrabold text-fg" : "font-semibold text-muted hover:text-fg"
                  }`}
                >
                  <span aria-hidden="true" className={isActive ? "text-blue-text" : "text-muted"}>
                    <CategoryIcon slug={node.slug} icon={node.icon} size={20} />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{localizedName(node, locale)}</span>
                  {typeof node.availableCount === "number" ? <span className="price-num shrink-0 text-xs font-bold text-muted">{node.availableCount}</span> : null}
                  <span aria-hidden="true" className="flex text-muted ltr:-scale-x-100">
                    <ChevronStartIcon size={14} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        {active ? (
          <div className="flex min-w-0 flex-col gap-5 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
              <b className="type-page-title text-fg">{localizedName(active, locale)}</b>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={join(getCategoryHref(active.slug), "condition=New")}
                  onClick={onNavigate}
                  className="tag-cut-cyan no-underline transition-opacity duration-150 hover:opacity-85"
                >
                  {tc("New")}
                </Link>
                <Link
                  href={join(getCategoryHref(active.slug), "condition=Used")}
                  onClick={onNavigate}
                  className="tag-cut-frame tag-cut-frame-blue no-underline"
                >
                  <span className="tag-cut-body">{tc("Used")}</span>
                </Link>
                <Link
                  href={getCategoryHref(active.slug)}
                  onClick={onNavigate}
                  className="inline-flex h-8 items-center gap-1.5 ps-2 text-[13px] font-extrabold text-blue-text no-underline decoration-2 underline-offset-4 hover:underline"
                >
                  {t("all", { name: localizedName(active, locale) })}
                  <ArrowEndIcon size={14} />
                </Link>
              </div>
            </div>

            {active.children.length > 0 ? (
              <ul className="m-0 grid list-none grid-cols-2 gap-x-6 gap-y-1 p-0 2xl:grid-cols-3">
                {active.children.map((child) => (
                  <li key={child.slug}>
                    <Link
                      href={getCategoryHref(child.slug)}
                      onClick={onNavigate}
                      className="flex min-h-10 items-center justify-between gap-3 border-b border-line text-sm font-semibold text-fg no-underline transition-colors duration-150 hover:border-blue hover:text-blue-text"
                    >
                      <span className="min-w-0 truncate">{localizedName(child, locale)}</span>
                      {typeof child.availableCount === "number" ? <span className="price-num shrink-0 text-xs font-bold text-muted">{child.availableCount}</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Link href={allProductsHref} onClick={onNavigate} className="text-sm font-bold text-blue-text">
                {t("allProducts")}
              </Link>
            )}
          </div>
        ) : null}

        <aside className="hidden p-6 ps-0 xl:block">
          <Link
            href={bundlesHref}
            onClick={onNavigate}
            data-tone="blue"
            className="banner-art group relative flex h-full min-h-[14rem] flex-col justify-end gap-2.5 overflow-hidden rounded-md border border-line-strong p-5 no-underline"
          >
            <span aria-hidden="true" className="absolute end-4 top-4 text-[#86dcff] opacity-90">
              <TagIcon size={44} />
            </span>
            <span className="tag-cut-cyan self-start">{t("offerTag")}</span>
            <span className="block text-xl font-black leading-tight text-white">{t("offerTitle")}</span>
            <span className="block text-xs font-medium leading-5 text-[#c9dcf0]">{t("offerText")}</span>
            <span className="inline-flex items-center gap-1.5 text-[13px] font-extrabold text-[#86dcff]">
              {t("offerCta")}
              <ArrowEndIcon size={15} />
            </span>
          </Link>
        </aside>
      </div>
    </div>
  );
}
