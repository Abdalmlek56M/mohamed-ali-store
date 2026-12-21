export interface OfferSnapshot {
  originalUnitPrice?: number | null;
  offerUnitPrice?: number | null;
  offerTitleAr?: string | null;
  offerTitleEn?: string | null;
}

/** The endpoint has already applied cost limits. A higher offer can never replace a cheaper tier. */
export function effectivePrice(base: number, offer?: number | null): number {
  return offer != null && offer >= 0 && offer < base ? offer : base;
}

/** Missing historical prices stay absent. An informational line never changes invoice totals. */
export function offerSnapshot(line: OfferSnapshot) {
  const { originalUnitPrice, offerUnitPrice } = line;
  if (originalUnitPrice == null || offerUnitPrice == null || effectivePrice(originalUnitPrice, offerUnitPrice) === originalUnitPrice) return null;
  return { originalUnitPrice, offerUnitPrice, offerTitleAr: line.offerTitleAr ?? null, offerTitleEn: line.offerTitleEn ?? null };
}

export function previousLineAmount(line: OfferSnapshot & { quantity: number }) {
  const snapshot = offerSnapshot(line);
  return snapshot ? Math.round(snapshot.originalUnitPrice * 100) * line.quantity / 100 : undefined;
}

/** The order API's subtotal is already net. Restore the coupon only for summaries showing a separate deduction. */
export function beforeCoupon(order: { subtotal: number; couponDiscount: number; deliveryFee: number; total: number }) {
  const net = Math.round(order.subtotal * 100);
  const includesCoupon = net + Math.round(order.deliveryFee * 100) === Math.round(order.total * 100);
  return includesCoupon && order.couponDiscount > 0
    ? (net + Math.round(order.couponDiscount * 100)) / 100
    : order.subtotal;
}

export function lineAfterOffer(line: OfferSnapshot & { lineTotal: number; quantity: number }) {
  const snapshot = offerSnapshot(line);
  return snapshot ? Math.round(snapshot.offerUnitPrice * 100) * line.quantity / 100 : line.lineTotal;
}
