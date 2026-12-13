import type { FilterValues } from "../kit/url-filters";
import { SELLER_KINDS } from "../purchases/purchase-rules.ts";

export type SupplierKind = (typeof SELLER_KINDS)[number];

export const SUPPLIER_FILTERS = { q: "", kind: "", owed: "", page: "1" };
export type SupplierValues = FilterValues<typeof SUPPLIER_FILTERS>;

export const SUPPLIER_KIND_FILTERS = ["", ...SELLER_KINDS] as const;

export function supplierKindKey(kind: string): SupplierKind | null {
  return SELLER_KINDS.find((entry) => entry === kind) ?? null;
}

export function owedOnlyFilter(value: string): boolean {
  return value === "1" || value === "true";
}
