import { parseCondition, type Condition } from "../../lib/condition.ts";
import { parseUsage, type Usage } from "../../lib/usage.ts";

/** Budget ranges in EGP (the selects and the home recommend chips share them); the labels live in `home.recommend.budgets`. */
export const BUDGETS = ["low", "mid", "high"] as const;
export type Budget = (typeof BUDGETS)[number];

/** The order of the list: the shop's own order, or by price. */
export const SORTS = ["default", "price_asc", "price_desc"] as const;
export type BuildSort = (typeof SORTS)[number];

const RANGES: Record<Budget, { min: number | null; max: number | null }> = {
  low: { min: null, max: 20000 },
  mid: { min: 20000, max: 35000 },
  high: { min: 35000, max: null }
};

export interface BuildsState {
  usage: Usage | null;
  budget: Budget | null;
  condition: Condition | null;
  sort: BuildSort;
  page: number;
}

export const EMPTY_BUILDS_STATE: BuildsState = { usage: null, budget: null, condition: null, sort: "default", page: 1 };

type RawParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);

/** Reads the list's filters, sort and page from the URL; unknown values are ignored. */
export function parseBuildsParams(params: RawParams): BuildsState {
  const budget = first(params.budget);
  const sort = first(params.sort);
  const page = Number(first(params.page));
  return {
    usage: parseUsage(first(params.usage)),
    budget: BUDGETS.find((entry) => entry === budget) ?? null,
    condition: parseCondition(first(params.condition)),
    sort: SORTS.find((entry) => entry === sort) ?? "default",
    page: Number.isInteger(page) && page >= 1 ? page : 1
  };
}

export function isBudget(value: string): value is Budget {
  return BUDGETS.some((entry) => entry === value);
}

export function isBuildSort(value: string): value is BuildSort {
  return SORTS.some((entry) => entry === value);
}

/** The price bounds the API takes (`minPrice` / `maxPrice`); absent bounds are left out. Condition, sort and page are applied after loading. */
export function toApiQuery(state: Pick<BuildsState, "usage" | "budget">): { usage?: string; minPrice?: number; maxPrice?: number } {
  const range = state.budget ? RANGES[state.budget] : null;
  return {
    ...(state.usage ? { usage: state.usage } : {}),
    ...(range?.min != null ? { minPrice: range.min } : {}),
    ...(range?.max != null ? { maxPrice: range.max } : {})
  };
}

/** The filters that narrow the list (not sort or page). */
export function activeBuildFilters(state: BuildsState): ("usage" | "budget" | "condition")[] {
  return (["usage", "budget", "condition"] as const).filter((key) => state[key] !== null);
}

/** `/builds?…` for a state with `patch` applied; defaults are left out, and changing a filter or the sort goes back to the first page. */
export function buildsHref(state: BuildsState, patch: Partial<BuildsState> = {}): string {
  const next = { ...state, page: 1, ...patch };
  const query = new URLSearchParams();
  if (next.usage) query.set("usage", next.usage);
  if (next.budget) query.set("budget", next.budget);
  if (next.condition) query.set("condition", next.condition);
  if (next.sort !== "default") query.set("sort", next.sort);
  if (next.page > 1) query.set("page", String(next.page));
  const text = query.toString();
  return text ? `/builds?${text}` : "/builds";
}
