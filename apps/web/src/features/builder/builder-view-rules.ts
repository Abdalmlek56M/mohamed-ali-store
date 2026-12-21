import type { Schemas } from "@mas/api-client";
import { withoutPowerIssues } from "./issue-text.ts";
import { slotLimit } from "./slot-limits.ts";
import { powerAdvice, type Evaluation, type PowerState } from "./builder-summary.ts";

type Issue = Schemas["BuilderIssue"];

/** The first slot (in the API's order) that is not in `taken`; `null` when every slot is filled. */
export function nextEmptySlot(slots: readonly { slot: string }[], taken: readonly string[]): string | null {
  return slots.find((entry) => !taken.includes(entry.slot))?.slot ?? null;
}

/** The most pieces of `part` the slot has room for and the store has in stock (never below one). `held` are all parts in that slot. */
export function partCeiling(part: { slot: string; item: { code: string; available: number } }, held: readonly { quantity: number; item: { code: string } }[]): number {
  const others = held.filter((entry) => entry.item.code !== part.item.code).reduce((sum, entry) => sum + entry.quantity, 0);
  return Math.max(1, Math.min(slotLimit(part.slot).units - others, part.item.available));
}

export type Severity = "conflict" | "warning";

/** The worst problem each slot is part of (a clash marks both of its slots); power problems are told by the power bar, so they are left out. */
export function slotSeverities(issues: readonly Issue[]): ReadonlyMap<string, Severity> {
  const severities = new Map<string, Severity>();
  for (const issue of withoutPowerIssues(issues)) {
    const severity: Severity = issue.level === "Conflict" ? "conflict" : "warning";
    for (const slot of [issue.slot, issue.otherSlot]) {
      if (slot && severities.get(slot) !== "conflict") severities.set(slot, severity);
    }
  }
  return severities;
}

/** "none": no parts; "conflict": a part clashes (the build cannot be ordered); "warning": a notice only; "ok": nothing to report. */
export type CompatibilityStatus = "none" | "ok" | "warning" | "conflict";

export function compatibilityStatus(evaluation: { parts: readonly unknown[]; issues: readonly Issue[] }): CompatibilityStatus {
  if (evaluation.parts.length === 0) return "none";
  // The overall badge must include PSU issues even though the power meter explains them.
  const issues = evaluation.issues;
  return issues.some((issue) => issue.level === "Conflict") ? "conflict" : issues.length > 0 ? "warning" : "ok";
}

/** Reflect local supply guidance in badges without turning advice into an order restriction. */
export function buildStatus(evaluation: Pick<Evaluation, "parts" | "issues" | "powerEstimateWatts" | "psuCapacityWatts">): CompatibilityStatus {
  const status = compatibilityStatus(evaluation);
  if (status !== "ok") return status;
  const { state } = powerAdvice(evaluation);
  return state === "near" || state === "over" || state === "missingCapacity" || state === "unverified" ? "warning" : status;
}

/** Do not turn a partial draw measurement into a wattage recommendation. */
export function powerMessage(state: PowerState, missingReference: boolean) {
  if (state === "unverified") return "loadOnly";
  if (!missingReference) return state;
  if (state === "over") return "overLoad";
  if (state === "near") return "nearLoad";
  return state === "missingCapacity" ? state : "loadOnly";
}

/** The colour of the power bar for what the estimate says. */
export function powerTone(state: PowerState): "brand" | "success" | "warning" | "danger" {
  return state === "ok" ? "success" : state === "over" ? "danger" : state === "unknown" ? "brand" : "warning";
}

/** How many parts (pieces) a build holds, for "7 parts". */
export function pieceCount(parts: readonly { quantity: number }[]): number {
  return parts.reduce((sum, part) => sum + part.quantity, 0);
}

export type OptionSort = "default" | "priceAsc" | "priceDesc";

interface SortableChoice {
  price: number;
  selected: boolean;
  block: string | null;
}

interface SortableGroup {
  new: SortableChoice | null;
  used: SortableChoice | null;
}

function groupPrice(group: SortableGroup, dir: "asc" | "desc"): number {
  const prices = [group.new?.price, group.used?.price].filter((value): value is number => value !== undefined);
  if (prices.length === 0) return dir === "asc" ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
  return dir === "asc" ? Math.min(...prices) : Math.max(...prices);
}

function groupCompatibleRank(group: SortableGroup): number {
  if (group.new?.selected || group.used?.selected) return 0;
  if (group.new?.block === null || group.used?.block === null) return 1;
  return 2;
}

/** Sorts grouped builder options by price while keeping selected and compatible parts ahead of incompatible ones. */
export function sortOptionGroups<T extends SortableGroup>(groups: readonly T[], sort: OptionSort): T[] {
  if (sort === "default") return [...groups];
  const dir = sort === "priceAsc" ? "asc" : "desc";
  return [...groups].sort((a, b) => {
    const rankDiff = groupCompatibleRank(a) - groupCompatibleRank(b);
    if (rankDiff !== 0) return rankDiff;
    const priceDiff = groupPrice(a, dir) - groupPrice(b, dir);
    return dir === "asc" ? priceDiff : -priceDiff;
  });
}

/** The budget is a local comparison only. No budget is written to the URL or to the quoted price. */
export function budgetBalance(input: string, total: number): number | null {
  const normalized = input.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace("٫", ".");
  if (!/^(?:\d{1,3}(?:[,٬]\d{3})+|\d+)(?:\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized.replace(/[,٬]/g, ""));
  return amount > 0 && Number.isFinite(amount) ? (Math.round(amount * 100) - Math.round(total * 100)) / 100 : null;
}

/**
 * Hides the floating mobile/tablet build bar only once the visitor has scrolled down into the footer.
 * On tall viewports (e.g. 768×1024 tablets) the footer can peek into view at `scrollY = 0` while the desktop sidebar is hidden.
 */
export function shouldHideMobileBuildBar(
  footerIntersecting: boolean,
  scrollY: number,
  footerTop: number,
  viewportHeight: number
): boolean {
  return footerIntersecting && scrollY > 40 && footerTop < viewportHeight - 120;
}
