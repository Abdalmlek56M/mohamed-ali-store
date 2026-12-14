import type { SpecDef } from "../../lib/categories.ts";

export interface SpecRow {
  key: string;
  name: string;
  value: string;
}

/** The words a yes/no spec shows ("نعم" / "لا"), never the stored `yes` / `no`. */
export interface YesNoWords {
  yes: string;
  no: string;
}

const NUMERIC = /^\d+(\.\d+)?$/;
const YES_NO = "YesNo";

const SPEC_VALUE_EN: Readonly<Record<string, string>> = {
  "هواء": "Air",
  "هوائي": "Air",
  "ماء": "Liquid",
  "مائي": "Liquid",
  "سائل": "Liquid"
};

const SPEC_VALUE_AR: Readonly<Record<string, string>> = {
  air: "هواء",
  liquid: "مائي",
  water: "مائي",
  aio: "تبريد مائي AIO"
};

/** Translates well-known choice spec values (like cooling type Air/Liquid) into the page's language when stored in the other language. */
export function localizeSpecValue(value: string, locale?: string): string {
  if (!locale) return value;
  const trimmed = value.trim();
  if (locale === "en") return SPEC_VALUE_EN[trimmed] ?? value;
  if (locale === "ar") return SPEC_VALUE_AR[trimmed.toLowerCase()] ?? value;
  return value;
}

function shown(def: SpecDef, value: string, words: YesNoWords, locale?: string): string {
  if (def.type === YES_NO) return value === "yes" ? words.yes : value === "no" ? words.no : value;
  if (def.unit && NUMERIC.test(value)) return `${value} ${def.unit}`;
  return localizeSpecValue(value, locale);
}

/** Item specs as table rows: the category's spec order and names first, then any key it does not define (shown as is). */
export function specRows(values: Record<string, string>, defs: SpecDef[], words: YesNoWords, locale?: string): SpecRow[] {
  const known = defs.flatMap((def) => {
    const value = values[def.key]?.trim();
    return value ? [{ key: def.key, name: def.name, value: shown(def, value, words, locale) }] : [];
  });
  const defined = new Set(defs.map((def) => def.key));
  const extra = Object.entries(values).flatMap(([key, value]) => (!defined.has(key) && value.trim() ? [{ key, name: key, value: localizeSpecValue(value.trim(), locale) }] : []));
  return [...known, ...extra];
}

/** The longest value a card shows; longer text (a list of ports) stays on the product page. */
const CARD_VALUE_MAX = 16;

/**
 * Up to `max` short facts for a catalog card: the specs buyers filter by first, then the rest, in the category's order.
 * Yes/no specs and plain counts without a unit ("6") are left out, since they mean nothing without their label.
 */
export function cardSpecs(values: Record<string, string>, defs: SpecDef[], max = 3, locale?: string): SpecRow[] {
  const usable = defs.filter((def) => def.type !== YES_NO && !(def.type === "Number" && !def.unit));
  const ranked = [...usable.filter((def) => def.isFilter), ...usable.filter((def) => !def.isFilter)];
  const keys = new Set(ranked.map((def) => def.key));
  return specRows(values, ranked, { yes: "", no: "" }, locale)
    .filter((row) => keys.has(row.key) && row.value.length <= CARD_VALUE_MAX)
    .slice(0, max);
}
