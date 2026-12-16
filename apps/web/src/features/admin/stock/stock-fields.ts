/** Small pure helpers shared by the inventory and purchase forms (numbers typed as text, partner choices). Tested next to it. */
import type { Partner } from "../expenses/expenses-api";
import type { ModelSuggestion } from "../purchases/purchases-api";

/** An optional amount typed in a field: empty is `null`, anything that is not a number is `NaN` (so the form can refuse it). */
export function parseAmount(text: string): number | null {
  const clean = text.trim();
  return clean === "" ? null : Number(clean);
}

/** The text a field shows for a stored amount. */
export function amountText(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

/** True for an empty field or a number that is not negative. */
export function optionalAmountOk(text: string): boolean {
  const value = parseAmount(text);
  return value === null || (Number.isFinite(value) && value >= 0);
}

/** True for a number that is not negative (an empty field is not a number). */
export function amountOk(text: string): boolean {
  const value = parseAmount(text);
  return value !== null && Number.isFinite(value) && value >= 0;
}

/** Converts a stored additive extra back to the final selling price shown in the form (empty when equal to base). */
export function extraToFinalPriceText(basePrice: number, extra: number | null | undefined): string {
  if (extra === null || extra === undefined || extra <= 0) return "";
  return amountText(Math.round((basePrice + extra) * 100) / 100);
}

/** Converts a final selling price typed in the form to the additive extra expected by the API (never negative, never doubles). */
export function finalPriceToExtra(basePriceText: string, finalPriceText: string): number | null {
  const finalPrice = parseAmount(finalPriceText);
  if (finalPrice === null || !Number.isFinite(finalPrice)) return null;
  const basePrice = parseAmount(basePriceText) ?? 0;
  const diff = Math.round((finalPrice - basePrice) * 100) / 100;
  return diff > 0 ? diff : 0;
}

/** True when an optional final selling price is empty or at least the base price. */
export function finalPriceOk(basePriceText: string, finalPriceText: string): boolean {
  const finalPrice = parseAmount(finalPriceText);
  if (finalPrice === null) return true;
  if (!Number.isFinite(finalPrice) || finalPrice < 0) return false;
  const basePrice = parseAmount(basePriceText);
  return basePrice === null || !Number.isFinite(basePrice) || finalPrice >= basePrice;
}

/** The partners that can finance a unit: active, paid by the parts they finance (a whole-shop partner never finances units). */
export function financingPartners(partners: readonly Partner[]): Partner[] {
  return partners.filter((partner) => partner.isActive && partner.basis === "FinancedParts");
}

export type PartnerBlock = "inactive" | "wholeShop";

/**
 * Every saved partner for a unit's partner select. Only an active partner paid from financed parts can be picked; the others stay
 * listed with the reason, so a saved partner never seems to be missing. `keepId` (the unit's saved partner) stays pickable.
 */
export function partnerChoices(partners: readonly Partner[], keepId: string | null = null): { partner: Partner; blocked: PartnerBlock | null }[] {
  const financing = new Set(financingPartners(partners).map((partner) => partner.id));
  return partners
    .map((partner) => ({
      partner,
      blocked: financing.has(partner.id) || partner.id === keepId ? null : partner.basis === "FinancedParts" ? "inactive" as const : "wholeShop" as const
    }))
    .sort((a, b) => Number(a.blocked !== null) - Number(b.blocked !== null));
}

/** The share a unit gives its partner: the unit's own percent, else the partner's default. */
export function partnerShare(partner: Partner, override: number | null): number {
  return override ?? partner.defaultPercent;
}

/** The model fields of a line or a new part: what is typed, the catalog product it was matched to, its category, brand and specs. */
interface ModelFields {
  modelName: string;
  productId: string;
  categoryId: string;
  brandId: string;
  specs: Record<string, string>;
}

/** A typed model name is no longer the suggestion that was picked: it is free text again. */
export const editModel = <T extends ModelFields>(fields: T, modelName: string): T => ({ ...fields, modelName, productId: "" });

/**
 * Picking a suggestion fills the model and its product. A model already in stock also copies its data ("نسخ من منتج موجود"):
 * the category, brand and specs of the item it was last entered with. Price, condition, serial and cost are never copied.
 * A catalog product only fills the category when there is none. Everything stays editable.
 */
export function applySuggestion<T extends ModelFields>(fields: T, suggestion: ModelSuggestion): T {
  const template = suggestion.template;
  return {
    ...fields,
    modelName: suggestion.modelName,
    productId: template?.productId ?? suggestion.productId ?? "",
    categoryId: template?.categoryId ?? (fields.categoryId || suggestion.categoryId || ""),
    brandId: template?.brandId ?? fields.brandId,
    specs: template ? { ...template.specs } : fields.specs
  };
}
