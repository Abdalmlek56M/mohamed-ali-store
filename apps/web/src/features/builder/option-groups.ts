import type { Schemas } from "@mas/api-client";
import { parseCondition, type Condition } from "../../lib/condition.ts";

type Option = Schemas["BuilderOptionView"];

/** Why a choice cannot be picked: no copy left, it clashes with the parts already chosen, or its slot (storage) already holds all it can. */
export type ChoiceBlock = "unavailable" | "incompatible" | "full";

export interface Choice {
  code: string;
  condition: Condition;
  /** The price the visitor sees for this choice (in-build or alone, as the build will be priced). */
  price: number;
  warrantyLabel: string | null;
  selected: boolean;
  block: ChoiceBlock | null;
  issues: Schemas["BuilderIssue"][];
}

/** One model with its جديد and مستعمل choices; a condition the store does not have for the model is `null`. */
export interface OptionGroup {
  key: string;
  modelName: string;
  thumbnailStorageKey: string | null;
  new: Choice | null;
  used: Choice | null;
}

function toChoice(option: Option, selectedCodes: ReadonlySet<string>, inBuildPrice: boolean, slotFull: boolean): Choice | null {
  const condition = parseCondition(option.item.condition);
  if (!condition) return null;
  const selected = selectedCodes.has(option.item.code);
  const block: ChoiceBlock | null = selected ? null : slotFull ? "full" : !option.isAvailable ? "unavailable" : !option.isCompatible ? "incompatible" : null;
  return {
    code: option.item.code,
    condition,
    price: inBuildPrice ? option.item.prices.inBuild : option.item.prices.alone,
    warrantyLabel: option.item.warrantyLabel,
    selected,
    block,
    issues: option.issues
  };
}

/** The more useful of two units of the same model and condition: the chosen one, then pickable ones, then the cheaper. */
function better(candidate: Choice, current: Choice): boolean {
  const rank = (choice: Choice) => (choice.selected ? 0 : choice.block === null ? 1 : choice.block === "incompatible" ? 2 : 3);
  return rank(candidate) !== rank(current) ? rank(candidate) < rank(current) : candidate.price < current.price;
}

/** Priority rank of a model group in the builder picker: selected first, then pickable/compatible, then incompatible/full. */
function groupPriority(group: OptionGroup): number {
  if (group.new?.selected || group.used?.selected) return 0;
  if (group.new?.block === null || group.used?.block === null) return 1;
  return 2;
}

/**
 * Groups the API's options (one per stock item) by model, omitting unavailable items that are not currently selected,
 * and sorting compatible/pickable groups ahead of incompatible ones. `slotFull` locks every choice that is not already chosen.
 */
export function groupOptions(options: readonly Option[], selectedCodes: ReadonlySet<string>, inBuildPrice: boolean, slotFull = false): OptionGroup[] {
  const groups = new Map<string, OptionGroup>();
  for (const option of options) {
    if (!option.isAvailable && !selectedCodes.has(option.item.code)) continue;
    const choice = toChoice(option, selectedCodes, inBuildPrice, slotFull);
    if (!choice) continue;
    const key = option.item.modelName.trim().toLowerCase();
    const group = groups.get(key) ?? { key, modelName: option.item.modelName, thumbnailStorageKey: null, new: null, used: null };
    group.thumbnailStorageKey ??= option.item.thumbnailStorageKey;
    const slot = choice.condition === "New" ? "new" : "used";
    const current = group[slot];
    if (!current || better(choice, current)) group[slot] = choice;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => groupPriority(a) - groupPriority(b));
}
