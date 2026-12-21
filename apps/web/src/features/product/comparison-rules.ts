import type { PriceOption } from "../cart/cart-rules.ts";
import { offeredOptions, priceOf, type Prices } from "./price-options.ts";

interface Listing {
  prices: Prices;
  priceOptions?: readonly string[] | null;
  offerPrice?: number | null;
}

/** The API resolves active offers. Only a lower positive offer changes this tier. */
export function unitQuote(item: Listing, option: PriceOption) {
  const regular = priceOf(item.prices, option);
  const offer = item.offerPrice;
  return offer != null && offer > 0 && offer < regular
    ? { price: offer, previousPrice: regular }
    : { price: regular, previousPrice: undefined };
}

/** Never infer standalone eligibility from the fallback selection, a label or the lowest price. */
export function comparisonData(item: Listing, category?: string, brand?: string) {
  const offered = offeredOptions(item.priceOptions ?? []);
  const alone = offered.includes("Alone") ? unitQuote(item, "Alone") : undefined;
  return {
    category, brand, option: offered[0],
    standalone: alone && Number.isFinite(alone.price) && alone.price > 0 ? alone : undefined
  };
}

export type ComparisonData = ReturnType<typeof comparisonData>;

/** Stable public HTML contract shared by the results and the primary product section. */
export function comparisonAttributes(data: ComparisonData) {
  return {
    "data-comparison-version": "1",
    "data-currency": "EGP",
    "data-category": data.category,
    "data-brand": data.brand,
    "data-price-option": data.option,
    "data-standalone-price": data.standalone?.price.toFixed(2),
    "data-standalone-previous-price": data.standalone?.previousPrice?.toFixed(2)
  };
}
