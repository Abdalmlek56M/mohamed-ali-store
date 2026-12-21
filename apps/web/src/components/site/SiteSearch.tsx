"use client";

import { ArrowRight, Clock, ImageOff, X } from "lucide-react";
import { ProductPhoto } from "@/components/ds/ProductPhoto";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, type FormEvent, type KeyboardEvent } from "react";
import { Price } from "@/components/ds/Price";
import { SearchField, type SearchCategory } from "@/components/ds/SearchField";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { buildTitle } from "@/features/builds/build-view";
import { cardPrice } from "@/features/product/price-options";
import { Link, getPathname, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { parseCondition } from "@/lib/condition";
import { localizedName } from "@/lib/localized-name";
import { mediaUrl } from "@/lib/media";
import { productPath } from "@/lib/seo/urls";
import type { MenuCategory } from "@/lib/storefront";
import { categoryCatalogHref as categoryHref } from "./site-nav-rules";
import { RECENT_SEARCHES_KEY, matchCategories, parseRecentSearches, pushRecentSearch } from "../layout/recent-searches-rules";
import { moveHighlight } from "../layout/search-rules";
import { useSearchSuggestions } from "./use-search-suggestions";

function readRecent(): string[] {
  try {
    return parseRecentSearches(window.localStorage.getItem(RECENT_SEARCHES_KEY));
  } catch {
    return [];
  }
}

function writeRecent(next: readonly string[]) {
  try {
    if (next.length === 0) window.localStorage.removeItem(RECENT_SEARCHES_KEY);
    else window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable: recent searches simply are not kept.
  }
}

const ROW = "flex items-center gap-3 rounded-sm px-2 py-2 transition-colors duration-120 ease-standard hover:bg-surface-3";
const SECTION_TITLE = "px-2 pb-1 text-overline uppercase text-text-3";

interface SiteSearchProps {
  categories: SearchCategory[];
  /** The menu categories, for matching typed text against category names. */
  menuCategories: MenuCategory[];
  className?: string;
}

/** The store search with live suggestions (items with photo, name and price; matching categories and builds; recent searches). */
export function SiteSearch({ categories, menuCategories, className }: SiteSearchProps) {
  const t = useTranslations("site.search");
  const td = useTranslations("ds");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const listId = useId();
  const [text, setText] = useState("");
  const [highlight, setHighlight] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const { query, items, builds } = useSearchSuggestions(text);

  const found = items ?? [];
  const matchedCategories = query ? matchCategories(menuCategories, query, 4) : [];
  const showRecent = query === null && text.trim().length === 0 && recent.length > 0;

  function remember(term: string) {
    const next = pushRecentSearch(readRecent(), term);
    setRecent(next);
    writeRecent(next);
  }

  /** Follows a suggestion: remembers the search and takes focus out so the panel closes. */
  function followed(term: string) {
    remember(term);
    (document.activeElement as HTMLElement | null)?.blur();
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const clean = text.trim();
    if (!clean) {
      event.preventDefault();
      return;
    }
    remember(clean);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((index) => moveHighlight(index, event.key === "ArrowDown" ? 1 : -1, found.length));
    } else if (event.key === "Enter" && query !== null && highlight >= 0 && found[highlight]) {
      event.preventDefault();
      followed(query);
      router.push(productPath(found[highlight].slug));
    }
  }

  let panel = null;
  if (showRecent) {
    panel = (
      <div className="p-2">
        <div className="flex items-center justify-between">
          <p className={SECTION_TITLE}>{t("recent")}</p>
          <button
            type="button"
            onClick={() => {
              setRecent([]);
              writeRecent([]);
            }}
            className="inline-flex items-center gap-1 rounded-xs px-2 text-caption text-text-2 hover:text-link"
          >
            <X className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
            {t("clearRecent")}
          </button>
        </div>
        <ul id={listId}>
          {recent.map((entry) => (
            <li key={entry}>
              <Link href={`/products?search=${encodeURIComponent(entry)}`} onClick={() => followed(entry)} className={cx(ROW, "min-h-10 text-body text-text")}>
                <Clock className="size-4 shrink-0 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{entry}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  } else if (query !== null) {
    panel = (
      <div className="max-h-[78dvh] overflow-y-auto overscroll-contain p-2">
        {matchedCategories.length > 0 ? (
          <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-2 pb-2 text-small">
            <span className="text-text-3">{t("inCategories")}</span>
            {matchedCategories.map((category) => (
              <Link key={category.slug} href={categoryHref(category.slug)} onClick={() => followed(query)} className="font-semibold text-link hover:text-primary">
                {localizedName(category, locale)}
              </Link>
            ))}
          </div>
        ) : null}

        <ul id={listId} role="listbox" aria-label={t("results")} aria-busy={items === undefined}>
          {items === undefined
            ? [0, 1].map((index) => (
                <li key={index} aria-hidden="true" className="flex items-center gap-3 px-2 py-2">
                  <span className="size-12 shrink-0 animate-pulse rounded-sm bg-surface-3 motion-reduce:animate-none" />
                  <span className="h-4 flex-1 animate-pulse rounded-sm bg-surface-3 motion-reduce:animate-none" />
                </li>
              ))
            : found.map((item, index) => {
                const condition = parseCondition(item.condition);
                return (
                  <li key={item.code} id={`${listId}-${index}`} role="option" aria-selected={index === highlight}>
                    <Link
                      href={productPath(item.slug)}
                      onClick={() => followed(query)}
                      onPointerEnter={() => setHighlight(index)}
                      className={cx(ROW, index === highlight && "bg-surface-3")}
                    >
                      <span className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-photo text-text-3">
                        {item.thumbnailStorageKey ? (
                          <ProductPhoto src={mediaUrl(item.thumbnailStorageKey)} alt="" fill sizes="48px" className={cx("object-contain p-1", !item.available && "opacity-60")} />
                        ) : (
                          <ImageOff className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                        )}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span dir="auto" className="line-clamp-2 text-body font-medium text-text">
                          <bdi>{item.modelName}</bdi>
                        </span>
                        {condition ? <span className="text-caption text-text-3">{td(condition === "New" ? "new" : "used")}</span> : null}
                      </span>
                      <Price amount={cardPrice(item)} size="sm" soldOut={!item.available} className="shrink-0 items-end" />
                    </Link>
                  </li>
                );
              })}
        </ul>

        {builds.length > 0 ? (
          <div className="mt-2 border-t border-border pt-2">
            <p className={SECTION_TITLE}>{t("inBuilds")}</p>
            <ul>
              {builds.map((build) => (
                <li key={build.code}>
                  <Link href={`/builds/${build.code}`} onClick={() => followed(query)} className={cx(ROW, "justify-between text-body font-medium text-text")}>
                    <span className="min-w-0 truncate">{buildTitle(build, locale)}</span>
                    <Price amount={build.salePrice} size="sm" soldOut={build.copies <= 0} className="shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {items !== undefined && found.length === 0 && builds.length === 0 ? (
          <p role="status" className="px-2 py-3 text-small text-text-2">
            {items === null ? t("failed") : t("empty", { query })}
          </p>
        ) : null}

        <Link
          href={`/products?search=${encodeURIComponent(query)}`}
          onClick={() => followed(query)}
          className="mt-2 flex h-10 items-center justify-between gap-2 border-t border-border px-2 pt-2 text-small font-semibold text-link hover:text-primary"
        >
          <span className="min-w-0 truncate">{t("viewAll", { query })}</span>
          <ArrowRight className="size-4 shrink-0 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <SearchField
      name="search"
      value={text}
      onValueChange={(value) => {
        setText(value);
        setHighlight(-1);
      }}
      placeholder={t("placeholder")}
      categories={categories}
      action={getPathname({ href: "/products", locale })}
      onSubmit={onSubmit}
      suggestions={panel}
      inputProps={{
        role: "combobox",
        "aria-expanded": panel !== null,
        "aria-controls": listId,
        "aria-autocomplete": "list",
        "aria-activedescendant": query !== null && highlight >= 0 ? `${listId}-${highlight}` : undefined,
        enterKeyHint: "search",
        onFocus: () => setRecent(readRecent()),
        onKeyDown
      }}
      className={className}
    />
  );
}
