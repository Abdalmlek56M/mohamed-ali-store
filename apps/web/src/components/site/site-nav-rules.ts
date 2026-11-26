import { catalogHref, parseCatalogParams } from "../../features/catalog/catalog-query.ts";
import type { Condition } from "../../lib/condition.ts";
import { categoryIconKey, type CategoryIconKey } from "../ui/category-icon-rules.ts";

/** A top category of the mega menu and the phone menu, ready to render (no functions, so it can cross to the client). */
export interface SiteCategory {
  id: string;
  /** Catalog slug: the value of the search category select. */
  slug: string;
  label: string;
  href: string;
  iconKey: CategoryIconKey;
  children: { label: string; href: string }[];
}

/** One source category: a menu category or a tree node (both carry these fields). */
export interface CategorySource {
  id: string;
  slug: string;
  name: string;
  nameEn?: string | null;
  icon?: string | null;
  children: readonly CategorySource[];
}

const EMPTY_STATE = parseCatalogParams({});

/** Catalog address of a category, optionally narrowed to one condition. */
export function categoryCatalogHref(slug: string, condition?: Condition): string {
  return catalogHref(EMPTY_STATE, { category: slug, condition: condition ?? null });
}

interface CategoryLabels {
  /** Display name in the visitor's language. */
  name: (item: { name: string; nameEn?: string | null }) => string;
  newIn: (name: string) => string;
  usedIn: (name: string) => string;
}

/**
 * The mega menu's categories: the menu categories in their order, each with its sub-categories (from the full tree, which
 * knows every active child) followed by "New" and "Used" links for that category.
 */
export function toSiteCategories(menu: readonly CategorySource[], tree: readonly CategorySource[], labels: CategoryLabels): SiteCategory[] {
  const treeById = new Map(tree.map((node) => [node.id, node]));
  return menu.map((category) => {
    const label = labels.name(category);
    const subs = (treeById.get(category.id) ?? category).children;
    return {
      id: category.id,
      slug: category.slug,
      label,
      href: categoryCatalogHref(category.slug),
      iconKey: categoryIconKey(category.slug, category.icon),
      children: [
        ...subs.map((sub) => ({ label: labels.name(sub), href: categoryCatalogHref(sub.slug) })),
        { label: labels.newIn(label), href: categoryCatalogHref(category.slug, "New") },
        { label: labels.usedIn(label), href: categoryCatalogHref(category.slug, "Used") }
      ]
    };
  });
}

/** True when the quick link's address is the page being shown: same path, and every query value of the link is in the URL. */
export function isNavLinkActive(href: string, pathname: string, params: { get(name: string): string | null }): boolean {
  const [withoutHash = ""] = href.split("#");
  const [path = "", query = ""] = withoutHash.split("?");
  if (pathname !== path) return false;
  for (const [key, value] of new URLSearchParams(query)) {
    if (params.get(key)?.toLowerCase() !== value.toLowerCase()) return false;
  }
  return true;
}

/** Shortens text to `max` characters with an ellipsis. */
export function truncateText(text: string, max: number): string {
  const clean = text.trim().replace(/\s+/g, " ");
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}\u2026`;
}
