import type { MenuCategory } from "@/lib/storefront";

export const RECENT_SEARCHES_KEY = "mas.recentSearches.v1";
export const RECENT_SEARCHES_LIMIT = 5;

/** Normalises and parses a stored JSON list of recent search queries. */
export function parseRecentSearches(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
      .slice(0, RECENT_SEARCHES_LIMIT);
  } catch {
    return [];
  }
}

/** Inserts `query` at the front of `existing` (case-insensitive dedup) up to `RECENT_SEARCHES_LIMIT`. */
export function pushRecentSearch(existing: readonly string[], query: string): string[] {
  const clean = query.trim().replace(/\s+/g, " ");
  if (clean.length < 2) return [...existing];
  const lower = clean.toLowerCase();
  const rest = existing.filter((item) => item.toLowerCase() !== lower);
  return [clean, ...rest].slice(0, RECENT_SEARCHES_LIMIT);
}

export interface FlatCategoryMatch {
  slug: string;
  name: string;
  nameEn: string | null;
}

/** Finds up to `limit` categories (root or child) whose Arabic or English name matches `query`. */
export function matchCategories(categories: readonly MenuCategory[], query: string, limit = 3): FlatCategoryMatch[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  const matches: FlatCategoryMatch[] = [];

  function walk(nodes: readonly MenuCategory[]) {
    for (const node of nodes) {
      if (matches.length >= limit) return;
      const ar = node.name.toLowerCase();
      const en = (node.nameEn ?? "").toLowerCase();
      if (ar.includes(needle) || en.includes(needle) || node.slug.toLowerCase().includes(needle)) {
        matches.push({ slug: node.slug, name: node.name, nameEn: node.nameEn ?? null });
      }
      if (node.children.length > 0) walk(node.children);
    }
  }

  walk(categories);
  return matches;
}

export interface SearchableBuild {
  code: string;
  titleAr: string | null;
  titleEn: string | null;
  suitableForAr: string | null;
  suitableForEn: string | null;
  salePrice: number;
  copies: number;
}

/** Filters published builds client-side against `query` (title, code, or usage note). */
export function matchBuilds<T extends SearchableBuild>(builds: readonly T[], query: string, limit = 3): T[] {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  return builds
    .filter((build) => {
      const hay = [build.code, build.titleAr, build.titleEn, build.suitableForAr, build.suitableForEn]
        .filter((part): part is string => typeof part === "string")
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    })
    .slice(0, limit);
}
