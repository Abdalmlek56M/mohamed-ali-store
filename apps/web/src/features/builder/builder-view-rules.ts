import type { Schemas } from "@mas/api-client";
import { withoutPowerIssues } from "./issue-text.ts";
import { slotLimit } from "./slot-limits.ts";
import type { PowerState } from "./builder-summary.ts";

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
  const issues = withoutPowerIssues(evaluation.issues);
  return issues.some((issue) => issue.level === "Conflict") ? "conflict" : issues.length > 0 ? "warning" : "ok";
}

/** The colour of the power bar for what the estimate says. */
export function powerTone(state: PowerState): "brand" | "success" | "warning" | "danger" {
  return state === "ok" ? "success" : state === "over" ? "danger" : state === "unknown" ? "brand" : "warning";
}

/** How many parts (pieces) a build holds, for "7 parts". */
export function pieceCount(parts: readonly { quantity: number }[]): number {
  return parts.reduce((sum, part) => sum + part.quantity, 0);
}
