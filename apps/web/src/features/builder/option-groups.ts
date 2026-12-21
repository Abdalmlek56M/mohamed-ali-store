import { effectivePrice } from "../product/offer-rules.ts";
import type { Schemas } from "@mas/api-client";
import { parseCondition, type Condition } from "../../lib/condition.ts";

type Option = Schemas["BuilderOptionView"];

/** Why a choice cannot be picked: no copy left, it clashes with the parts already chosen, or its slot (storage) already holds all it can. */
export type ChoiceBlock = "unavailable" | "incompatible" | "full";

export interface Choice {
  tier?: "InBuild" | "Alone";
  priceLabels?: Schemas["PriceTierLabels"] | null;
  code: string;
  condition: Condition;
  /** The price the visitor sees for this choice (in-build or alone, as the build will be priced). */
  price: number;
  previousPrice?: number;
  /** Available units in stock when provided by the API (used to clamp multi-quantity slot replacements). */
  available?: number;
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
  specs: Record<string, string>;
  new: Choice | null;
  used: Choice | null;
}

export interface SpecFilterChip {
  specKey: string;
  specLabel: string;
  value: string;
  count: number;
}

function toChoice(option: Option, selectedCodes: ReadonlySet<string>, inBuildPrice: boolean, slotFull: boolean): Choice | null {
  const condition = parseCondition(option.item.condition);
  if (!condition) return null;
  const base = inBuildPrice ? option.item.prices.inBuild : option.item.prices.alone;
  const price = effectivePrice(base, option.item.offerPrice);
  const selected = selectedCodes.has(option.item.code);
  const block: ChoiceBlock | null = !option.isAvailable ? "unavailable" : !option.isCompatible ? "incompatible" : !selected && slotFull ? "full" : null;
  return {
    ...(option.item.priceLabels ? { priceLabels: option.item.priceLabels, tier: inBuildPrice ? "InBuild" as const : "Alone" as const } : {}),
    code: option.item.code,
    condition,
    price,
    ...(price < base ? { previousPrice: base } : {}),
    available: option.item.available,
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
 * carrying model specs, and sorting compatible/pickable groups ahead of incompatible ones.
 */
export function groupOptions(options: readonly Option[], selectedCodes: ReadonlySet<string>, inBuildPrice: boolean, slotFull = false): OptionGroup[] {
  const groups = new Map<string, OptionGroup>();
  for (const option of options) {
    if (!option.isAvailable && !selectedCodes.has(option.item.code)) continue;
    const choice = toChoice(option, selectedCodes, inBuildPrice, slotFull);
    if (!choice) continue;
    const key = option.item.modelName.trim().toLowerCase();
    const group = groups.get(key) ?? {
      key,
      modelName: option.item.modelName,
      thumbnailStorageKey: null,
      specs: {},
      new: null,
      used: null
    };
    group.thumbnailStorageKey ??= option.item.thumbnailStorageKey;
    if (Object.keys(group.specs).length === 0 && option.item.specs) {
      group.specs = { ...option.item.specs };
    }
    const slot = choice.condition === "New" ? "new" : "used";
    const current = group[slot];
    if (!current || better(choice, current)) group[slot] = choice;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => groupPriority(a) - groupPriority(b));
}

const PRIORITY_SPEC_KEYS = [
  "socket",
  "memory_type",
  "chipset",
  "form_factor",
  "vram",
  "vram_gb",
  "capacity",
  "capacity_gb",
  "power_w",
  "wattage",
  "storage_type",
  "efficiency",
  "gpu_maker",
  "cooler_type",
  "interface"
];

/** Extracts top quick-filter chips (e.g. AM4, AM5, LGA 1700, DDR4, DDR5) with live item counts from loaded builder options. */
export function extractSpecFilters(groups: readonly OptionGroup[], specNames: Readonly<Record<string, string>>, maxChips = 8): SpecFilterChip[] {
  const counts = new Map<string, SpecFilterChip>();
  for (const group of groups) {
    for (const [rawKey, rawVal] of Object.entries(group.specs)) {
      const value = rawVal?.trim();
      if (!value || value.length > 22) continue;
      const lowerKey = rawKey.toLowerCase();
      if (!PRIORITY_SPEC_KEYS.some((k) => lowerKey.includes(k))) continue;
      const id = `${rawKey}::${value}`;
      const existing = counts.get(id);
      if (existing) existing.count += 1;
      else counts.set(id, { specKey: rawKey, specLabel: specNames[rawKey] ?? rawKey, value, count: 1 });
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .slice(0, maxChips);
}

/** True when a group matches the selected quick-filter spec chip (or no chip is active). */
export function matchesSpecFilter(group: OptionGroup, active: { specKey: string; value: string } | null): boolean {
  if (!active) return true;
  return group.specs[active.specKey]?.trim() === active.value;
}

/** Filter individual conditions too. A selected item can become incompatible after another pick. */
function compatibleChoice(choice: Choice | null) {
  return choice?.block === "incompatible" || choice?.block === "unavailable" ? null : choice;
}

/** Splits loaded option groups into compatible/shown vs hidden incompatible count when compatible-only mode is active. */
export function filterCompatibleGroups(
  groups: readonly OptionGroup[],
  compatibleOnly: boolean
): { visible: OptionGroup[]; hiddenIncompatible: number } {
  if (!compatibleOnly) return { visible: [...groups], hiddenIncompatible: 0 };
  const compatible = groups.map((group) => ({
    ...group, new: compatibleChoice(group.new), used: compatibleChoice(group.used)
  })).filter((group) => group.new || group.used);
  const hiddenIncompatible = groups.length - compatible.length;
  return { visible: compatible, hiddenIncompatible };
}
