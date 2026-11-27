export interface CashierOrderLike {
  reference: string;
  channel: string;
  customerName: string;
  phoneNumber: string;
  fulfillmentMethod: string;
  status: string;
  total: number;
  createdAtUtc: string;
}

/** True when a store-pickup order is confirmed or preparing and waiting for customer hand-over. */
export function isPickupWaiting(order: Pick<CashierOrderLike, "fulfillmentMethod" | "status">): boolean {
  return order.fulfillmentMethod.toLowerCase() === "pickup" && (order.status === "Confirmed" || order.status === "Preparing");
}

/** Case-insensitive match against order reference, customer name, or phone number. */
export function matchesOrderQuery(order: Pick<CashierOrderLike, "reference" | "customerName" | "phoneNumber">, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    order.reference.toLowerCase().includes(needle) ||
    order.customerName.toLowerCase().includes(needle) ||
    order.phoneNumber.toLowerCase().includes(needle)
  );
}

/** Counts and totals today's non-cancelled POS sales (`todayIso` is YYYY-MM-DD in Cairo time). */
export function todayPosSummary(orders: readonly Pick<CashierOrderLike, "channel" | "status" | "total" | "createdAtUtc">[], todayIso: string): { count: number; total: number } {
  let count = 0;
  let total = 0;
  for (const order of orders) {
    if (order.channel.toLowerCase() !== "pos") continue;
    if (order.status === "Cancelled") continue;
    if (!order.createdAtUtc.startsWith(todayIso)) continue;
    count += 1;
    total += order.total;
  }
  return { count, total };
}
