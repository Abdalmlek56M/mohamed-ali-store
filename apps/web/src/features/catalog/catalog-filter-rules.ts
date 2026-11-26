/** Brands listed in the filter before "Show more". */
export const BRAND_PREVIEW = 8;

/** The brands the filter lists: the first few (the selected one always among them), or all when expanded. */
export function visibleBrands<T extends { slug: string }>(brands: readonly T[], selected: string | null, expanded: boolean): T[] {
  if (expanded || brands.length <= BRAND_PREVIEW) return [...brands];
  const first = brands.slice(0, BRAND_PREVIEW);
  const chosen = selected && !first.some((brand) => brand.slug === selected) ? brands.find((brand) => brand.slug === selected) : undefined;
  return chosen ? [...first.slice(0, BRAND_PREVIEW - 1), chosen] : first;
}

function amount(text: string): number | null {
  const value = text.trim() === "" ? NaN : Number(text);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** The price inputs as URL values: blank or invalid means no bound; a minimum above the maximum swaps them. */
export function priceBounds(min: string, max: string): { min: number | null; max: number | null } {
  const low = amount(min);
  const high = amount(max);
  return low !== null && high !== null && low > high ? { min: high, max: low } : { min: low, max: high };
}
