import { effectivePrice } from "../product/offer-rules.ts";
import { gpuSupplyReference, referenceSupply, powerAdvice, showsInBuildPrice, type Evaluation } from "./builder-summary.ts";
import { budgetBalance, nextEmptySlot } from "./builder-view-rules.ts";
import type { Choice, OptionGroup } from "./option-groups.ts";
import { takesQuantity, takesSeveralParts } from "./slot-limits.ts";

export function nextBuildStep(slots: readonly { slot: string }[], evaluation: Evaluation) {
  const available = new Set(slots.map(({ slot }) => slot));
  const occupied = evaluation.parts.map((part) => part.slot);
  const unavailable = evaluation.parts.find((p) => !p.isAvailable && available.has(p.slot));
  const conflict = evaluation.issues.find((issue) => issue.level === "Conflict" && available.has(issue.slot));
  const power = powerAdvice(evaluation).state;
  const supply = (power === "over" || power === "near" || power === "missingCapacity") && available.has("PSU") ? "PSU" : null;
  const slot = unavailable?.slot ?? conflict?.slot ?? supply ?? nextEmptySlot(slots, occupied);
  return { slot, repair: slot !== null && occupied.includes(slot) };
}

export interface Suggestion {
  code: string;
  total: number;
  balance: number | null;
}

/** Compare only visible, unselected choices. The server still checks the actual selection. */
export function lowestEligibleOption(
  slot: string,
  groups: readonly OptionGroup[],
  stock: ReadonlyMap<string, number>,
  evaluation: Evaluation,
  budget: string
): Suggestion | null {
  if (evaluation.missingCodes.length || (budget.trim() && budgetBalance(budget, 0) === null)) return null;
  const kept = evaluation.parts.filter((part) => part.slot !== slot || takesSeveralParts(slot));
  if (kept.some((part) => !part.isAvailable)) return null;
  const quantity = takesQuantity(slot) && !takesSeveralParts(slot)
    ? evaluation.parts.find((part) => part.slot === slot)?.quantity ?? 1 : 1;
  const tier = showsInBuildPrice(kept.map((part) => part.slot), slot) ? "inBuild" : "alone";
  const subtotal = kept.reduce((sum, part) => sum + Math.round(effectivePrice(part.item.prices[tier], part.item.offerPrice ?? part.offerUnitPrice) * 100) * part.quantity, 0);
  if (slot === "PSU" && kept.some((part) => part.slot === "GPU") && !referenceSupply(kept)) return null;
  const minimum = slot === "PSU" ? powerAdvice({ ...evaluation, parts: kept, psuCapacityWatts: null }).recommended : null;
  let best: Choice | null = null;
  for (const group of groups) {
    if (slot === "GPU" && kept.some((part) => part.slot === "PSU")) {
      const reference = gpuSupplyReference(group);
      if (!reference || !evaluation.psuCapacityWatts || evaluation.psuCapacityWatts < reference) continue;
    }
    if (slot === "PSU") {
      const watts = group.specs.power_w?.trim().match(/^(\d{2,5})\s*w?$/i);
      if (!minimum || !watts || Number(watts[1]) < minimum) continue;
    }
    for (const choice of [group.new, group.used]) {
      if (!choice || choice.selected || choice.block || choice.issues.length || (stock.get(choice.code) ?? 0) < quantity) continue;
      if (!best || choice.price < best.price) best = choice;
    }
  }
  if (!best) return null;
  // Keep a healthy, cheaper selection. A higher-priced replacement only gets guidance when repairing a problem.
  const current = !takesSeveralParts(slot) && evaluation.parts.find(part => part.slot === slot);
  if (current && current.isAvailable && current.unitPrice <= best.price) {
    const power = powerAdvice(evaluation).state;
    const repair = evaluation.issues.some(issue => issue.slot === slot || issue.otherSlot === slot)
      || (slot === "PSU" && power === "missingCapacity")
      || ((slot === "PSU" || slot === "GPU") && (power === "over" || power === "near"));
    if (!repair) return null;
  }
  const total = (subtotal + Math.round(best.price * 100) * quantity) / 100;
  const balance = budgetBalance(budget, total);
  return { code: best.code, total, balance };
}

/** A budget shortfall can be explained, but must never be labelled as a recommendation. */
export function suggestOption(...args: Parameters<typeof lowestEligibleOption>): Suggestion | null {
  const lowest = lowestEligibleOption(...args);
  return lowest && (lowest.balance ?? 0) >= 0 ? lowest : null;
}
