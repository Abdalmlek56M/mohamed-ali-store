import { parseCondition, type Condition } from "../../lib/condition.ts";
import type { BuildsState } from "./build-query.ts";

/** Builds per page of the list. */
export const BUILDS_PAGE_SIZE = 12;

/** Part names a build card lists (the card's header says how many parts there are in all). */
export const KEY_PARTS_SHOWN = 4;

interface Listed {
  salePrice: number;
  units: readonly { condition: string }[];
}

/** A build is "New" when every part is new; one used part makes it "Used" (customers only ever see these two words). */
export function buildCondition(units: readonly { condition: string }[]): Condition {
  return units.some((unit) => parseCondition(unit.condition) === "Used") ? "Used" : "New";
}

export interface BuildsPage<T> {
  items: T[];
  /** Builds matching the filters, over all pages. */
  total: number;
  /** The page shown (the requested one, brought back into range). */
  page: number;
}

/** The builds the API returned, narrowed by condition, sorted and cut to the requested page. */
export function listBuilds<T extends Listed>(builds: readonly T[], state: Pick<BuildsState, "condition" | "sort" | "page">): BuildsPage<T> {
  const matching = state.condition ? builds.filter((build) => buildCondition(build.units) === state.condition) : [...builds];
  if (state.sort === "price_asc") matching.sort((a, b) => a.salePrice - b.salePrice);
  if (state.sort === "price_desc") matching.sort((a, b) => b.salePrice - a.salePrice);
  const pages = Math.max(1, Math.ceil(matching.length / BUILDS_PAGE_SIZE));
  const page = Math.min(state.page, pages);
  return { items: matching.slice((page - 1) * BUILDS_PAGE_SIZE, page * BUILDS_PAGE_SIZE), total: matching.length, page };
}

/** How many parts of a build are new and used. */
export function conditionCounts(units: readonly { condition: string }[]): Record<Condition, number> {
  const used = units.filter((unit) => parseCondition(unit.condition) === "Used").length;
  return { New: units.length - used, Used: used };
}

/** The builder slot a part belongs to, from the category it is in; `null` when no slot covers it. */
export function unitSlot(categoryId: string | null, slots: readonly { slot: string; categoryIds: readonly string[] }[]): string | null {
  return categoryId ? (slots.find((entry) => entry.categoryIds.includes(categoryId))?.slot ?? null) : null;
}
