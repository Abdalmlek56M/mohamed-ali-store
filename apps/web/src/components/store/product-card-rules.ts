/** Whole-percent discount between a struck old price and the current price; null when there is no real discount (under 1%). */
export function discountPercent(price: number, previousPrice: number | null | undefined): number | null {
  if (previousPrice === null || previousPrice === undefined || previousPrice <= price || price < 0) return null;
  const percent = Math.round(((previousPrice - price) / previousPrice) * 100);
  return percent >= 1 ? percent : null;
}
