import type { BadgeTone } from "@/components/ds/Badge";

export const STOCKTAKE_STATUSES = ["Open", "Completed", "Cancelled"] as const;
export type StocktakeStatus = (typeof STOCKTAKE_STATUSES)[number];

export const STOCKTAKE_OUTCOMES = ["Matched", "Unexpected", "Unknown"] as const;
export type StocktakeOutcome = (typeof STOCKTAKE_OUTCOMES)[number];

export function stocktakeStatusKey(status: string): StocktakeStatus {
  return (STOCKTAKE_STATUSES as readonly string[]).includes(status) ? (status as StocktakeStatus) : "Open";
}

export function stocktakeStatusTone(status: string): BadgeTone {
  switch (stocktakeStatusKey(status)) {
    case "Completed":
      return "success";
    case "Cancelled":
      return "danger";
    default:
      return "brand";
  }
}

export function stocktakeOutcomeKey(outcome: string): StocktakeOutcome {
  return (STOCKTAKE_OUTCOMES as readonly string[]).includes(outcome) ? (outcome as StocktakeOutcome) : "Unknown";
}

export function stocktakeOutcomeTone(outcome: string): BadgeTone {
  switch (stocktakeOutcomeKey(outcome)) {
    case "Matched":
      return "success";
    case "Unexpected":
      return "warning";
    default:
      return "danger";
  }
}

/** Completion percentage (0-100) of expected units matched in a stocktake session. */
export function stocktakeProgress(matched: number, expected: number): number {
  if (expected <= 0) return matched > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, Math.round((matched / expected) * 100)));
}

/** Validate the full scan instead of truncating it into a different barcode. */
export function validScanLength(code: string) {
  return code.trim().length <= 128;
}
