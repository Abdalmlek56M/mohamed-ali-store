/**
 * Customer-facing warranty visibility rules (`docs/ui/brief.md §4` & `docs/01-business.md §9`).
 * Controlled exclusively by `controls.warrantyEnabled` from `GET /api/v1/storefront/settings` (default `false`).
 * Admin screens are unaffected by this flag.
 */
export function isCustomerWarrantyVisible(warrantyEnabled: boolean | null | undefined): boolean {
  return warrantyEnabled === true;
}

export function filterCustomerWarrantyNav<T extends { key: string }>(
  items: readonly T[],
  warrantyEnabled: boolean | null | undefined
): T[] {
  if (isCustomerWarrantyVisible(warrantyEnabled)) return [...items];
  return items.filter((item) => item.key !== "warranties" && item.key !== "warranty");
}
