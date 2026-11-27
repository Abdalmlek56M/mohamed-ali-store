import type { BadgeTone } from "../../components/ds/Badge.tsx";
import type { PaymentMethodKey as PaymentMarkKey } from "../../components/ui/payment-marks-rules.ts";
import { orderStatusKey } from "../tracking/tracking-steps.ts";

export const ORDERS_PAGE_SIZE = 8;

/** The badge tone of an order status: waiting is a warning, moving along is brand blue. */
export function orderBadgeTone(status: string): BadgeTone {
  switch (orderStatusKey(status)) {
    case "New":
      return "warning";
    case "Delivered":
      return "success";
    case "Cancelled":
      return "danger";
    default:
      return "brand";
  }
}

/** An order that is neither delivered nor cancelled. */
export function isOpenOrder(status: string): boolean {
  const key = orderStatusKey(status);
  return key !== "Delivered" && key !== "Cancelled";
}

/** What is left to pay when the order arrives: the remaining amount less a deposit still due before it ships. */
export function onReceipt(order: { remaining: number; upfrontDue: number }): number {
  return Math.max(0, order.remaining - Math.max(0, order.upfrontDue));
}

/** The three figures on top of the orders page. */
export function orderStats(orders: readonly { status: string }[]): { total: number; inProgress: number; delivered: number } {
  return {
    total: orders.length,
    inProgress: orders.filter((order) => isOpenOrder(order.status)).length,
    delivered: orders.filter((order) => orderStatusKey(order.status) === "Delivered").length
  };
}

/** Pieces in an order (quantities added up). */
export function pieceCount(items: readonly { quantity: number }[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

/** The slice of a list for a 1-based page; a page past the end gives the last one. */
export function pageOf<T>(items: readonly T[], page: number, size: number): { rows: T[]; page: number } {
  const last = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, page), last);
  return { rows: items.slice((current - 1) * size, current * size), page: current };
}

/** The payment mark that stands for the order's method; an unknown method has none. */
export function paymentMark(method: string): PaymentMarkKey | null {
  switch (method) {
    case "CashOnDelivery":
      return "cash";
    case "InstaPay":
      return "instaPay";
    case "Wallet":
      return "wallet";
    default:
      return null;
  }
}
