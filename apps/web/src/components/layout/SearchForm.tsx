"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { unwrap, type Schemas } from "@mas/api-client";
import { ArrowEndIcon, ClockIcon, CloseIcon, SearchIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { PriceTagRow } from "@/components/store/PriceTagRow";
import { buildTitle } from "@/features/builds/build-view";
import { cardPrice } from "@/features/product/price-options";
import { Link, getPathname, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { browserApi } from "@/lib/api/browser";
import { parseCondition } from "@/lib/condition";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import { localizedName } from "@/lib/localized-name";
import { productPath } from "@/lib/seo/urls";
import type { MenuCategory } from "@/lib/storefront";
import { categoryHref } from "./nav-links";
import { RECENT_SEARCHES_KEY, matchBuilds, matchCategories, parseRecentSearches, pushRecentSearch } from "./recent-searches-rules";
import { SUGGEST_LIMIT, moveHighlight, suggestQuery } from "./search-rules";

const SUGGEST_DELAY_MS = 240;

type Suggestions = {
  query: string;
  items: Schemas["StoreItemCard"][] | null;
  builds: Schemas["AssemblyPublicView"][];
};

function readStoredRecent(): string[] {
  if (typeof window === "undefined") return [];
  try {
    return parseRecentSearches(window.localStorage.getItem(RECENT_SEARCHES_KEY));
  } catch {
    return [];
  }
}

function writeStoredRecent(next: readonly string[]): void {
  try {
    if (next.length === 0) window.localStorage.removeItem(RECENT_SEARCHES_KEY);
    else window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Store search (`brief.md §4`): one large field with a category select, a submit button and live suggestions.
 * Results appear in a full-width panel directly under the field:
 * - Categories as plain text links
 * - Items as compact `PriceTagRow` rows (photo, name, plain text condition, large Montserrat price)
 * - Recent searches remembered locally.
 */
export function SearchForm({
  categories = [],
  id = "header-search",
  withCategorySelect = true
}: {
  categories?: readonly MenuCategory[];
  /** Input id; unique per instance when the form is rendered twice (header and sticky bar). */
  id?: string;
  /** The category select at the start of the field (desktop main header only). */
  withCategorySelect?: boolean;
}) {
  const t = useTranslations("header");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const listId = useId();
  const box = useRef<HTMLFormElement>(null);
  const [text, setText] = useState("");
  const [categorySlug, setCategorySlug] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [result, setResult] = useState<Suggestions | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const query = useDebouncedValue(suggestQuery(text), SUGGEST_DELAY_MS);
  const categoryId = categories.find((category) => category.slug === categorySlug)?.id;
  const close = useCallback(() => setOpen(false), []);
  useDismiss(box, open, close);

  useEffect(() => {
    if (!query) return;
    let live = true;
    const api = browserApi();
    Promise.all([
      unwrap(api.GET("/api/v1/store/items", { params: { query: { search: query, pageSize: SUGGEST_LIMIT, ...(categoryId ? { categoryId } : {}) } } })).then(
        (page) => page?.items ?? [],
        () => null
      ),
      unwrap(api.GET("/api/v1/store/assemblies")).then(
        (list) => list ?? [],
        () => []
      )
    ]).then(([items, allBuilds]) => {
      if (live) setResult({ query, items, builds: matchBuilds(allBuilds, query, 2) });
    });
    return () => {
      live = false;
    };
  }, [query, categoryId]);

  function remember(term: string) {
    const next = pushRecentSearch(readStoredRecent(), term);
    setRecent(next);
    writeStoredRecent(next);
  }

  function clearRecent() {
    setRecent([]);
    writeStoredRecent([]);
  }

  const current = suggestQuery(text);
  const ready = result !== null && result.query === current ? result.items : undefined;
  const items = ready ?? [];
  const builds = result !== null && result.query === current ? result.builds : [];
  const matchedCategories = current ? matchCategories(categories, current, 4) : [];
  const allHref = `/products?search=${encodeURIComponent(current ?? "")}${categorySlug ? `&category=${encodeURIComponent(categorySlug)}` : ""}`;
  const showRecent = open && current === null && text.trim().length === 0 && recent.length > 0;
  const showSuggestions = open && current !== null;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const clean = text.trim();
    if (!clean) {
      event.preventDefault();
      return;
    }
    remember(clean);
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setHighlight((index) => moveHighlight(index, event.key === "ArrowDown" ? 1 : -1, items.length));
    } else if (event.key === "Enter" && showSuggestions && highlight >= 0 && items[highlight]) {
      event.preventDefault();
      remember(current ?? text);
      setOpen(false);
      router.push(productPath(items[highlight].slug));
    }
  }

  return (
    <form
      ref={box}
      action={getPathname({ href: "/products", locale })}
      method="get"
      role="search"
      className="relative w-full min-w-0"
      onSubmit={onSubmit}
    >
      <label htmlFor={id} className="sr-only">
        {t("searchLabel")}
      </label>
      <div className="flex h-11 w-full min-w-0 items-stretch overflow-hidden rounded-sm border-2 border-line-strong bg-panel-raised transition-colors duration-150 focus-within:border-blue">
        {withCategorySelect && categories.length > 0 ? (
          <select
            name="category"
            aria-label={t("searchCategory")}
            value={categorySlug}
            onChange={(event) => setCategorySlug(event.target.value)}
            className="hidden max-w-[11rem] shrink-0 cursor-pointer border-0 border-e-2 border-line-strong bg-panel px-3 text-[13px] font-extrabold text-fg outline-none focus-visible:bg-panel-raised md:block"
          >
            <option value="">{t("allCategories")}</option>
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {localizedName(category, locale)}
              </option>
            ))}
          </select>
        ) : null}
        <input
          id={id}
          type="search"
          name="search"
          enterKeyHint="search"
          autoComplete="off"
          role="combobox"
          aria-expanded={showSuggestions || showRecent}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showSuggestions && highlight >= 0 ? `${listId}-${highlight}` : undefined}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setHighlight(-1);
            setOpen(true);
          }}
          onFocus={() => {
            setRecent(readStoredRecent());
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder={t("searchPlaceholder")}
          className="h-full min-w-0 flex-1 border-0 bg-transparent px-3.5 text-sm font-medium text-fg outline-none placeholder:text-muted/80"
        />
        <button
          type="submit"
          aria-label={t("searchSubmit")}
          className="flex w-12 shrink-0 items-center justify-center bg-blue text-on-blue transition-colors duration-150 hover:bg-blue-hover"
        >
          <SearchIcon size={19} />
        </button>
      </div>

      {showRecent ? (
        <div className="fade-instant absolute inset-x-0 top-full z-50 mt-1.5 w-full overflow-hidden rounded-sm border border-line-strong bg-panel p-2 text-fg">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="type-label font-bold">{t("recentSearches")}</span>
            <button
              type="button"
              onClick={clearRecent}
              className="inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-bold text-muted hover:bg-panel-raised hover:text-fg"
            >
              <CloseIcon size={13} />
              {t("clearRecent")}
            </button>
          </div>
          <ul id={listId} className="m-0 flex list-none flex-col p-0">
            {recent.map((entry) => (
              <li key={entry}>
                <Link
                  href={`/products?search=${encodeURIComponent(entry)}`}
                  onClick={() => {
                    setText(entry);
                    remember(entry);
                    close();
                  }}
                  className="flex min-h-9 items-center gap-2.5 rounded-sm px-2.5 text-sm font-medium text-fg transition-colors duration-150 hover:bg-panel-raised"
                >
                  <span aria-hidden="true" className="text-muted">
                    <ClockIcon size={14} />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{entry}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {showSuggestions ? (
        <div className="fade-instant absolute inset-x-0 top-full z-50 mt-1.5 max-h-[78dvh] w-full overflow-y-auto overscroll-contain rounded-sm border border-line-strong bg-panel text-fg">
          {matchedCategories.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 text-xs">
              <span className="font-bold text-muted">{t("categoriesMatch")}:</span>
              {matchedCategories.map((cat) => (
                <Link
                  key={cat.slug}
                  href={categoryHref(cat.slug)}
                  onClick={() => {
                    remember(current);
                    close();
                  }}
                  className="font-bold text-blue-text underline-offset-4 hover:underline"
                >
                  {localizedName(cat, locale)}
                </Link>
              ))}
            </div>
          ) : null}

          <ul id={listId} role="listbox" aria-label={t("searchResults")} aria-busy={ready === undefined} className="m-0 flex list-none flex-col px-3 p-0">
            {ready === undefined
              ? [0, 1].map((index) => (
                  <li key={index} aria-hidden="true" className="flex items-center gap-3 border-b border-line py-2.5">
                    <span className="size-[88px] shrink-0 animate-pulse rounded-sm bg-panel-raised" />
                    <span className="h-4 flex-1 animate-pulse rounded-sm bg-panel-raised" />
                  </li>
                ))
              : items.map((item, index) => (
                  <li
                    key={item.code}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === highlight}
                    onPointerEnter={() => setHighlight(index)}
                    onClick={() => {
                      remember(current);
                      close();
                    }}
                    className={index === highlight ? "bg-blue-soft -mx-3 px-3" : ""}
                  >
                    <PriceTagRow
                      href={productPath(item.slug)}
                      name={item.modelName}
                      condition={parseCondition(item.condition)}
                      price={cardPrice(item)}
                      soldOut={!item.available}
                      thumbnailStorageKey={item.thumbnailStorageKey}
                    />
                  </li>
                ))}
          </ul>

          {builds.length > 0 ? (
            <div className="border-t border-line px-3 py-2">
              <div className="pb-1 type-label font-bold">{t("buildsMatch")}</div>
              <ul className="m-0 flex list-none flex-col p-0">
                {builds.map((build) => (
                  <li key={build.code}>
                    <Link
                      href={`/builds/${build.code}`}
                      onClick={() => {
                        remember(current);
                        close();
                      }}
                      className="flex items-center justify-between gap-3 py-1.5 text-sm font-bold text-fg transition-colors duration-150 hover:text-blue-text"
                    >
                      <span className="min-w-0 truncate">{buildTitle(build, locale)}</span>
                      <Price amount={build.salePrice} size="sm" tone="deal" soldOut={build.copies <= 0} className="shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {ready !== undefined && items.length === 0 && builds.length === 0 ? (
            <p role="status" className="m-0 px-3 py-3 text-sm text-muted">
              {ready === null ? t("searchFailed") : t("searchEmpty", { query: current })}
            </p>
          ) : null}

          <Link
            href={allHref}
            onClick={() => {
              remember(current);
              close();
            }}
            className="flex min-h-10 items-center justify-between gap-2 border-t border-line px-3 text-xs font-extrabold text-blue-text transition-colors duration-150 hover:bg-panel-raised"
          >
            {t("searchAll", { query: current })}
            <span aria-hidden="true" className="flex">
              <ArrowEndIcon size={15} />
            </span>
          </Link>
        </div>
      ) : null}
    </form>
  );
}
