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

export const LOOKUP_FILTERS = ["active", "completed", "cancelled", "store", "all"] as const;
export type LookupFilter = (typeof LOOKUP_FILTERS)[number];

/** True when an order belongs to the chosen cashier lookup tab (`active` is the default). */
export function matchesLookupFilter(order: Pick<CashierOrderLike, "status" | "channel">, filter: LookupFilter): boolean {
  switch (filter) {
    case "active":
      return order.status !== "Delivered" && order.status !== "Completed" && order.status !== "Cancelled";
    case "completed":
      return order.status === "Delivered" || order.status === "Completed";
    case "cancelled":
      return order.status === "Cancelled";
    case "store":
      return isStoreChannel(order.channel);
    case "all":
      return true;
  }
}

/** Sorts cashier orders newest first by creation timestamp. */
export function sortCashierOrders<T extends Pick<CashierOrderLike, "createdAtUtc">>(orders: readonly T[]): T[] {
  return [...orders].sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc));
}

/** True when a store-pickup order is new, confirmed, or preparing and waiting for customer hand-over. */
export function isPickupWaiting(order: Pick<CashierOrderLike, "fulfillmentMethod" | "status"> & { paymentStatus?: string }): boolean {
  if (order.paymentStatus === "Refunded") return false;
  return order.fulfillmentMethod.toLowerCase() === "pickup" && (order.status === "New" || order.status === "Confirmed" || order.status === "Preparing");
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

const isStoreChannel = (channel: string) => ["pos", "store"].includes(channel.toLowerCase());

const CAIRO_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Cairo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

function toCairoDay(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso.slice(0, 10) : CAIRO_DAY.format(date);
}

/** Counts and totals today's non-cancelled in-store / POS sales (`todayIso` is YYYY-MM-DD in Cairo time). */
export function todayPosSummary(orders: readonly Pick<CashierOrderLike, "channel" | "status" | "total" | "createdAtUtc">[], todayIso: string): { count: number; total: number } {
  let count = 0;
  let total = 0;
  for (const order of orders) {
    if (!isStoreChannel(order.channel)) continue;
    if (order.status === "Cancelled") continue;
    if (toCairoDay(order.createdAtUtc) !== todayIso) continue;
    count += 1;
    total += order.total;
  }
  return { count, total };
}
