"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { unwrap, type Schemas } from "@mas/api-client";
import { ConditionBadge } from "@/components/ui/ConditionBadge";
import { ArrowEndIcon, ClockIcon, CloseIcon, FolderIcon, ImagePlaceholderIcon, SearchIcon } from "@/components/ui/icons";
import { Price } from "@/components/ui/Price";
import { buildTitle } from "@/features/builds/build-view";
import { cardPrice } from "@/features/product/price-options";
import { Link, getPathname, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { browserApi } from "@/lib/api/browser";
import { parseCondition } from "@/lib/condition";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import { localizedName } from "@/lib/localized-name";
import { mediaUrl } from "@/lib/media";
import { productPath } from "@/lib/seo/urls";
import type { MenuCategory } from "@/lib/storefront";
import { categoryHref } from "./nav-links";
import { RECENT_SEARCHES_KEY, matchBuilds, matchCategories, parseRecentSearches, pushRecentSearch } from "./recent-searches-rules";
import { SUGGEST_LIMIT, moveHighlight, suggestQuery } from "./search-rules";

const SUGGEST_DELAY_MS = 260;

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
    // Ignore storage quota / privacy mode errors.
  }
}

/**
 * Search-first header combobox (`brief.md §4`):
 * - Suggests matching items (photo, name, condition chip, Montserrat price), categories, and ready builds as you type.
 * - Remembers recent searches locally (`mas.recentSearches.v1`) when focused empty.
 */
export function SearchForm({ categories = [] }: { categories?: readonly MenuCategory[] }) {
  const t = useTranslations("header");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const listId = useId();
  const box = useRef<HTMLFormElement>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [result, setResult] = useState<Suggestions | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const query = useDebouncedValue(suggestQuery(text), SUGGEST_DELAY_MS);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(box, open, close);

  useEffect(() => {
    if (!query) return;
    let live = true;
    const api = browserApi();
    Promise.all([
      unwrap(api.GET("/api/v1/store/items", { params: { query: { search: query, pageSize: SUGGEST_LIMIT } } })).then(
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
  }, [query]);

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
  const matchedCategories = current ? matchCategories(categories, current, 3) : [];
  const allHref = `/products?search=${encodeURIComponent(current ?? "")}`;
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
      <label htmlFor="header-search" className="sr-only">
        {t("searchLabel")}
      </label>
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3.5 flex items-center text-blue-text">
        <SearchIcon size={18} />
      </span>
      <input
        id="header-search"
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
        className="h-11 w-full rounded-sm border border-line-strong bg-canvas pe-3.5 ps-10 text-sm text-fg transition-colors placeholder:text-muted hover:border-muted focus:border-blue focus:outline-none"
      />

      {showRecent ? (
        <div className="mega-in absolute start-0 top-full z-50 mt-2 w-full overflow-hidden rounded-md border border-line-strong bg-panel p-2 text-fg">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="type-label font-bold">{t("recentSearches")}</span>
            <button
              type="button"
              onClick={clearRecent}
              className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-bold text-muted hover:bg-panel-raised hover:text-fg"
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
                  className="flex min-h-10 items-center gap-2.5 rounded-sm px-2.5 text-sm font-medium text-fg hover:bg-panel-raised"
                >
                  <span aria-hidden="true" className="text-muted">
                    <ClockIcon size={15} />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{entry}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {showSuggestions ? (
        <div className="mega-in absolute start-0 top-full z-50 mt-2 w-full overflow-hidden rounded-md border border-line-strong bg-panel text-fg md:w-[max(100%,460px)]">
          {matchedCategories.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-line p-2.5">
              <span className="type-label pe-1 font-bold">{t("categoriesMatch")}:</span>
              {matchedCategories.map((cat) => (
                <Link
                  key={cat.slug}
                  href={categoryHref(cat.slug)}
                  onClick={() => {
                    remember(current);
                    close();
                  }}
                  className="press inline-flex min-h-8 items-center gap-1.5 rounded-sm border border-line-strong bg-panel-raised px-2.5 text-xs font-bold text-fg hover:border-blue"
                >
                  <FolderIcon size={13} />
                  {localizedName(cat, locale)}
                </Link>
              ))}
            </div>
          ) : null}

          <ul id={listId} role="listbox" aria-label={t("searchResults")} aria-busy={ready === undefined} className="m-0 flex list-none flex-col p-1.5">
            {ready === undefined
              ? [0, 1, 2].map((index) => (
                  <li key={index} aria-hidden="true" className="flex items-center gap-3 p-2">
                    <span className="size-12 shrink-0 animate-pulse rounded-sm bg-panel-raised" />
                    <span className="h-4 flex-1 animate-pulse rounded-sm bg-panel-raised" />
                  </li>
                ))
              : items.map((item, index) => {
                  const condition = parseCondition(item.condition);
                  return (
                    <li key={item.code} id={`${listId}-${index}`} role="option" aria-selected={index === highlight}>
                      <Link
                        href={productPath(item.slug)}
                        onClick={() => {
                          remember(current);
                          close();
                        }}
                        onPointerEnter={() => setHighlight(index)}
                        className={`flex items-center gap-3 rounded-sm p-2 transition-colors ${index === highlight ? "bg-blue-soft" : "hover:bg-panel-raised"}`}
                      >
                        <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line bg-panel-raised text-muted">
                          {item.thumbnailStorageKey ? (
                            // eslint-disable-next-line @next/next/no-img-element -- media is served by the API through the same-origin rewrite
                            <img src={mediaUrl(item.thumbnailStorageKey)} alt="" width={48} height={48} className="product-photo h-full w-full object-cover" />
                          ) : (
                            <ImagePlaceholderIcon size={20} />
                          )}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                          <span dir="ltr" className="line-clamp-2 text-start text-sm font-bold leading-5 text-fg [unicode-bidi:isolate]">
                            {item.modelName}
                          </span>
                          {condition ? <ConditionBadge condition={condition} /> : null}
                        </span>
                        <Price amount={cardPrice(item)} size="sm" tone="deal" soldOut={!item.available} className="shrink-0" />
                      </Link>
                    </li>
                  );
                })}
          </ul>

          {builds.length > 0 ? (
            <div className="border-t border-line p-1.5">
              <div className="px-2 py-1 type-label font-bold">{t("buildsMatch")}</div>
              <ul className="m-0 flex list-none flex-col p-0">
                {builds.map((build) => (
                  <li key={build.code}>
                    <Link
                      href={`/builds/${build.code}`}
                      onClick={() => {
                        remember(current);
                        close();
                      }}
                      className="flex items-center justify-between gap-3 rounded-sm px-2.5 py-2 hover:bg-panel-raised"
                    >
                      <span className="min-w-0 truncate text-sm font-bold text-fg">{buildTitle(build, locale)}</span>
                      <Price amount={build.salePrice} size="sm" tone="deal" soldOut={build.copies <= 0} className="shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {ready !== undefined && items.length === 0 && builds.length === 0 ? (
            <p role="status" className="m-0 px-4 pb-3 pt-1 text-sm text-muted">
              {ready === null ? t("searchFailed") : t("searchEmpty", { query: current })}
            </p>
          ) : null}

          <Link
            href={allHref}
            onClick={() => {
              remember(current);
              close();
            }}
            className="flex min-h-11 items-center justify-between gap-2 border-t border-line px-4 text-sm font-bold text-blue-text transition-colors hover:bg-panel-raised"
          >
            {t("searchAll", { query: current })}
            <span aria-hidden="true" className="flex">
              <ArrowEndIcon size={16} />
            </span>
          </Link>
        </div>
      ) : null}
    </form>
  );
}
