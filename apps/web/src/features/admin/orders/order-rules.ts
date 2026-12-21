/**
 * ADM-Orders: the status workflow, payment gates and list filters, mirroring the server's `OrderRules` so the page offers
 * only the actions the API accepts (the server still decides). Pure, so it is tested.
 */
import type { Order } from "./orders-api";
import { latinNumber } from "../../../lib/digits.ts";

export function canEditOrderContact(order: Pick<Order, "status">, approve: boolean, seeContact: boolean) {
  return approve && seeContact && ["New", "Confirmed", "Preparing"].includes(order.status);
}

const orderDigits = (value: string) => latinNumber(value).replace(/\D/g, "");

export const validOrderPhone = (value: string) => /^\+?[\d٠-٩۰-۹()\s-]+$/.test(value.trim()) && /^\d{8,15}$/.test(orderDigits(value));

interface ContactDraft {
  phone: string;
  same: boolean;
  whatsApp: string;
  email: string;
  note: string;
  address: Record<"area" | "street" | "building" | "landmark", string>;
}

export function contactUpdate(order: Pick<Order, "rowVersion" | "fulfillmentMethod" | "address">, draft: ContactDraft) {
  const { area, street, building, landmark } = draft.address;
  const changed = (["area", "street", "building", "landmark"] as const).some(key =>
    draft.address[key].trim() !== (order.address?.[key] ?? "").trim());
  return {
    phone: orderDigits(draft.phone),
    phoneHasWhatsApp: draft.same,
    whatsAppNumber: draft.same ? null : orderDigits(draft.whatsApp) || null,
    customerEmail: draft.email.trim() || null,
    address: order.fulfillmentMethod === "Delivery" && changed
      ? { area: area.trim(), street: street.trim(), building: building.trim() || null, landmark: landmark.trim() || null }
      : null,
    rowVersion: order.rowVersion, note: draft.note.trim() || null
  };
}

export function contactIssue(status: number, code: unknown) {
  if (status === 403) return "denied";
  if (status === 400) return "invalid";
  if (status !== 409) return "failed";
  switch (code) {
    case "ORDER_CONTACT_EDIT_LOCKED": return "locked";
    case "BLACKLIST_CONFLICT": return "blocked";
    case "COUPON_ALREADY_USED": return "used";
    case "COUPON_CONFLICT": return "coupon";
    default: return "changed";
  }
}

/** Never put server-provided text, amounts or unrelated identifiers into the operator's notice. */
export function confirmationConflict(order: Pick<Order, "id" | "status" | "channel"> & { items: { id: string }[] },
  problem: Record<string, unknown>) {
  if (order.channel !== "Online" || order.status !== "New" || problem.code !== "ORDER_CONFIRMATION_COST_CONFLICT" ||
      problem.orderId !== order.id) return null;
  const ids = new Set(Array.isArray(problem.orderItemIds) ? problem.orderItemIds : []);
  return order.items.filter(item => ids.has(item.id)).map(item => item.id);
}

type OrderState = Pick<Order,
  "status" | "fulfillmentMethod" | "isBlacklisted" | "paymentStatus" | "paymentRequired" | "upfrontDue" | "remaining">;
type DepositState = Pick<Order, "status" | "paymentStatus" | "depositAmount" | "upfrontAmount" | "paidAmount">;

export const ORDER_STATUSES = ["New", "Confirmed", "Preparing", "Shipped", "Delivered", "Completed", "Cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ["Unpaid", "PendingVerification", "Paid", "Refunded", "Waived"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Payment statuses staff may set by hand; refunds and waivers have their own actions. */
export const SETTABLE_PAYMENT_STATUSES = ["Unpaid", "PendingVerification", "Paid"] as const;

/** Money taken at the store or recorded later for any order (the API records every payment as a store payment). */
export const STORE_PAYMENT_METHODS = ["Cash", "InstaPay", "Wallet", "BankTransfer"] as const;
export type StorePaymentMethod = (typeof STORE_PAYMENT_METHODS)[number];

export const ORDER_CHANNELS = ["Online", "Store"] as const;

export function orderStatusKey(status: string): OrderStatus {
  return ORDER_STATUSES.find((value) => value === status) ?? "New";
}

export function paymentStatusKey(status: string): PaymentStatus {
  return PAYMENT_STATUSES.find((value) => value === status) ?? "Unpaid";
}

const isClosed = (order: Pick<Order, "status">) => order.status === "Completed" || order.status === "Cancelled";

/** The steps shown above the order: a pickup order skips Shipped. */
export function orderTrail(order: Pick<Order, "fulfillmentMethod">): OrderStatus[] {
  return order.fulfillmentMethod === "Delivery"
    ? ["New", "Confirmed", "Preparing", "Shipped", "Delivered", "Completed"]
    : ["New", "Confirmed", "Preparing", "Delivered", "Completed"];
}

/** The forward step from the current status (not Completed, which has its own action); null when there is none. */
export function nextStatus(order: Pick<Order, "status" | "fulfillmentMethod" | "paymentStatus">): OrderStatus | null {
  if (order.paymentStatus === "Refunded") return null;
  switch (order.status) {
    case "New": return "Confirmed";
    case "Confirmed": return "Preparing";
    case "Preparing": return order.fulfillmentMethod === "Delivery" ? "Shipped" : "Delivered";
    case "Shipped": return "Delivered";
    default: return null;
  }
}

type Collected = Pick<Order, "status" | "paidAmount" | "refundedAmount">;

export function netCollected(order: Collected): number {
  return Math.max(0, Math.round(order.paidAmount * 100) - Math.round(order.refundedAmount * 100)) / 100;
}

export const canCancel = (order: Collected) => !isClosed(order) && netCollected(order) === 0;

export function canRefundBeforeDelivery(order: Collected): boolean {
  return ["New", "Confirmed", "Preparing", "Shipped"].includes(order.status) && netCollected(order) > 0;
}

export function refundIssue(code: unknown) {
  switch (code) {
    case "INSUFFICIENT_ACCOUNT_BALANCE": return "insufficient";
    case "NO_REFUNDABLE_BALANCE": return "noBalance";
    case "POST_DELIVERY_USE_RETURNS": return "returns";
    case "IDEMPOTENCY_KEY_CONFLICT": return "conflict";
    default: return "changed";
  }
}

/**
 * Why the forward step would be refused, or null when it is allowed: a blacklisted customer's order is confirmed only after
 * full prepayment; an order is prepared only after its upfront payment (shipping and deposit).
 */
export function nextStatusBlock(order: OrderState): "blacklist" | "upfront" | null {
  const next = nextStatus(order);
  if (next === "Confirmed" && order.isBlacklisted && order.paymentStatus !== "Paid") return "blacklist";
  if (next === "Preparing" && order.upfrontDue > 0) return "upfront";
  return null;
}

/** Complete is offered from Delivered; it needs Paid when payment is required, else Paid (pickup paid at the store) or an explicit waiver. */
export function completeBlock(order: OrderState): "notDelivered" | "unpaid" | "notWaived" | null {
  if (order.status !== "Delivered") return "notDelivered";
  if (order.paymentRequired && order.paymentStatus !== "Paid") return "unpaid";
  if (!order.paymentRequired && order.paymentStatus !== "Paid" && order.paymentStatus !== "Waived") return "notWaived";
  return null;
}

export type PrimaryOrderAction = "advance" | "complete" | "recordPayment" | null;

export interface OrderActionPermissions {
  approve: boolean;
  complete: boolean;
  verifyPayment: boolean;
}

/**
 * Selects the single primary next action for an order so the drawer never shows competing primary buttons:
 * - If the forward status step is blocked by payment (blacklist prepayment or upfront due), recording payment takes priority.
 * - Else if the order has an unblocked forward step and staff can approve orders, advancing takes priority.
 * - Else if the order is Delivered, completing takes priority when unblocked, or recording payment when unpaid blocks completion.
 * - Else if staff can still record payment on an open order, recording payment is the primary action.
 */
export function primaryOrderAction(order: OrderState, perms: OrderActionPermissions): PrimaryOrderAction {
  const next = nextStatus(order);
  const block = nextStatusBlock(order);
  const takePayment = perms.verifyPayment && canTakePayment(order);

  if (next) {
    if (block !== null) return takePayment ? "recordPayment" : null;
    if (perms.approve) return "advance";
    return takePayment ? "recordPayment" : null;
  }

  if (order.status === "Delivered") {
    const compBlock = completeBlock(order);
    if (compBlock === null && perms.complete) return "complete";
    if (compBlock !== null && takePayment) return "recordPayment";
    return null;
  }

  return takePayment ? "recordPayment" : null;
}

/** Money can be recorded while something is left to pay on an open order. */
export function paymentOpen(order: Pick<Order, "status" | "paymentStatus">): boolean {
  return !isClosed(order) && !["Paid", "Waived", "Refunded"].includes(order.paymentStatus);
}

export function canTakePayment(order: OrderState): boolean {
  return paymentOpen(order) && order.remaining > 0;
}

export function canCollectPickupCash(order: OrderState, hasPermission: boolean): boolean {
  return hasPermission && order.fulfillmentMethod === "Pickup" && canTakePayment(order);
}

export function canWaivePayment(order: Pick<Order, "status" | "paymentStatus" | "paidAmount">): boolean {
  return paymentOpen(order) && order.paidAmount === 0;
}

/** The deposit can be waived alone while the order is open, has one, and none of it has been paid (mirrors the API rule). */
export function canWaiveDeposit(order: DepositState): boolean {
  return (order.depositAmount ?? 0) > 0 && paymentOpen(order)
    && order.paidAmount <= order.upfrontAmount - (order.depositAmount ?? 0);
}

/** The manual status select is hidden once nothing is left to pay (the API refuses "unpaid" on a paid order). */
export function canSetPaymentStatus(order: OrderState): boolean {
  return paymentOpen(order) && order.remaining > 0;
}

/** The dashboard's "needs you today" lists that are a view of the orders list: money still due on an order on its way, and reservations that ended. */
export const ORDER_TODOS = ["awaitingPayment", "expiredReservations"] as const;
export type OrderTodo = (typeof ORDER_TODOS)[number];

export function orderTodoKey(value: string): OrderTodo | "" {
  return ORDER_TODOS.find((todo) => todo === value) ?? "";
}

const ON_THE_WAY: readonly string[] = ["Confirmed", "Preparing", "Shipped", "Delivered"];
const FINISHED: readonly string[] = ["Cancelled", "Completed", "Delivered"];

/** The same two counts the dashboard shows (the API's `DashboardShopState.TodoAsync`), so a link from there lists exactly those orders. */
export function matchesOrderTodo(order: Pick<Order, "status" | "paymentStatus" | "reservationExpiredAtUtc">, todo: OrderTodo | ""): boolean {
  if (todo === "awaitingPayment") return ON_THE_WAY.includes(order.status) && (order.paymentStatus === "Unpaid" || order.paymentStatus === "PendingVerification");
  if (todo === "expiredReservations") return Boolean(order.reservationExpiredAtUtc) && !FINISHED.includes(order.status);
  return true;
}

/** Stock is held only while the order waits to leave the store. */
export const holdsReservation = (order: Pick<Order, "status">) => order.status === "Confirmed" || order.status === "Preparing";

export const hasShipping = (order: Pick<Order, "status" | "fulfillmentMethod">) =>
  order.fulfillmentMethod === "Delivery" && !isClosed(order);

/** "The customer could not be reached" can be recorded (and the customer emailed) while the order is open. */
export const canMarkUnreachable = (order: Pick<Order, "status">) => !isClosed(order);

/** The invoice exists once the order is delivered (a later cancel keeps it, voided). */
export const hasInvoice = (order: Pick<Order, "status">) => order.status === "Delivered" || order.status === "Completed";

export type ReservationState =
  | { kind: "none" }
  | { kind: "held"; until: string; hoursLeft: number }
  | { kind: "expired"; at: string };

/** The list's "الحجز" cell: held until (hours left), expired (the admin decides), or nothing. */
export function reservationState(order: Pick<Order, "status" | "reservedUntilUtc" | "reservationExpiredAtUtc">, now: Date): ReservationState {
  if (!holdsReservation(order) || !order.reservedUntilUtc) return { kind: "none" };
  if (order.reservationExpiredAtUtc) return { kind: "expired", at: order.reservationExpiredAtUtc };
  const left = (new Date(order.reservedUntilUtc).getTime() - now.getTime()) / 3_600_000;
  return left <= 0 ? { kind: "expired", at: order.reservedUntilUtc } : { kind: "held", until: order.reservedUntilUtc, hoursLeft: Math.ceil(left) };
}

export interface OrderAddressParts {
  governorate: string | null;
  area: string | null;
  street: string | null;
  building: string | null;
  landmark: string | null;
}

/** The address as one line: governorate › area › street › building, then the landmark when present. */
export function orderAddressText(address: OrderAddressParts | null | undefined, governorate: (code: string) => string): string | null {
  if (!address) return null;
  const first = [address.governorate ? governorate(address.governorate) : null, address.area, address.street, address.building]
    .filter((part): part is string => Boolean(part && part.trim()));
  if (first.length === 0) return address.landmark?.trim() || null;
  return `${first.join(" › ")}${address.landmark?.trim() ? `، ${address.landmark.trim()}` : ""}`;
}

/** The order history newest first; equal timestamps keep the server's order. */
export function orderTimeline<T extends Pick<Order["events"][number], "createdAtUtc">>(events: readonly T[]): T[] {
  return [...events].sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc));
}

/** A payment event's amount as a number, or null when the note is not an amount. */
export function eventPaymentAmount(amount: string | null): number | null {
  if (amount === null || amount.trim() === "") return null;
  const value = Number(amount);
  return Number.isFinite(value) ? value : null;
}

/** First line's name and how many more lines the order has. */
export function orderContent(order: Pick<Order, "items">): { first: string; more: number } {
  return { first: order.items[0]?.name ?? "", more: Math.max(0, order.items.length - 1) };
}

const digits = (value: string) => value.replace(/\D/g, "");

/** Search by reference, customer name or phone (any spelling of the digits); channel filter. */
export function filterOrders<T extends Pick<Order, "reference" | "customerName" | "phoneNumber" | "channel">>(
  orders: readonly T[], filters: { q: string; channel: string }
): T[] {
  const q = filters.q.trim().toLowerCase();
  // Phones are stored locally (01…); a typed +20 / 0020 prefix is read the same way.
  const qDigits = digits(q).replace(/^(?:00)?20(?=1)/, "0");
  return orders.filter((order) => {
    if (filters.channel && order.channel !== filters.channel) return false;
    if (!q) return true;
    return order.reference.toLowerCase().includes(q) || order.customerName.toLowerCase().includes(q) ||
      (qDigits.length >= 3 && digits(order.phoneNumber).includes(qDigits));
  });
}

export type OrderEventKey =
  | { key: "created"; channel: string | null }
  | { key: "status"; status: OrderStatus }
  | { key: "payment"; method: string; amount: string | null }
  | { key: "paymentStatus"; status: PaymentStatus }
  | { key: "preDeliveryRefund" }
  | { key: "contactUpdated" }
  | { key: "shipping" | "reservation" | "reservationExpired" | "reservationReleased" | "unreachable" }
  | { key: "other"; type: string };

const PAYMENT_STATUS_EVENTS: readonly string[] = ["Unpaid", "PendingVerification", "Paid", "Refunded", "Waived"];

/** The server's event types (`Status:Confirmed`, `Payment:Cash`, …) as a label key for the timeline. */
export function orderEventKey(event: { eventType: string; notes: string | null }): OrderEventKey {
  const [head, tail = ""] = event.eventType.split(":", 2);
  if (head === "Contact" && tail === "Updated") return { key: "contactUpdated" };
  if (head === "OrderCreated") return { key: "created", channel: event.notes };
  if (head === "Status") return { key: "status", status: orderStatusKey(tail) };
  if (head === "Payment") {
    if (tail === "PreDeliveryRefund") return { key: "preDeliveryRefund" };
    return PAYMENT_STATUS_EVENTS.includes(tail)
      ? { key: "paymentStatus", status: paymentStatusKey(tail) }
      : { key: "payment", method: tail, amount: event.notes };
  }
  if (head === "Shipping") return { key: "shipping" };
  if (head === "Contact" && tail === "Unreachable") return { key: "unreachable" };
  if (head === "Reservation") return { key: "reservation" };
  if (head === "ReservationExpired") return { key: tail === "Released" ? "reservationReleased" : "reservationExpired" };
  return { key: "other", type: event.eventType };
}

/** The payment form's amount: what is left, as text with at most 2 decimals; a typed amount is valid when 0 < amount ≤ left. */
export function paymentAmountValid(text: string, remaining: number): boolean {
  const amount = Number(text);
  return /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text.trim()) && Number.isFinite(amount) && amount > 0 && amount <= remaining;
}

export const RESERVATION_MAX_HOURS = 720;

export function reservationHoursValid(text: string): boolean {
  const hours = Number(text);
  return Number.isInteger(hours) && hours >= 1 && hours <= RESERVATION_MAX_HOURS;
}

/** A waiver needs a reason of at least 5 characters. */
export const waiverReasonValid = (reason: string) => reason.trim().length >= 5 && reason.trim().length <= 500;

/** The number to message the customer on WhatsApp: the phone when it is on WhatsApp, else the separate WhatsApp number, else none. */
export function orderWhatsAppNumber(order: Pick<Order, "phoneNumber" | "phoneHasWhatsApp" | "whatsAppNumber">): string | null {
  const number = order.phoneHasWhatsApp ? order.phoneNumber : order.whatsAppNumber;
  return number ? customerWhatsAppNumber(number) : null;
}

/** The customer's number for `whatsAppUrl`: an Egyptian mobile stored locally (01…) in international form; others unchanged. */
export function customerWhatsAppNumber(phone: string): string {
  const local = digits(phone);
  return local.startsWith("01") && local.length === 11 ? `20${local.slice(1)}` : local;
}

/** The statuses shown as board columns, left to right along the order's life (cancelled orders stay in the list view). */
export const BOARD_STATUSES = ["New", "Confirmed", "Preparing", "Shipped", "Delivered", "Completed"] as const satisfies readonly OrderStatus[];

/** Groups orders into the board's columns (newest first) with each column's order value. */
export function boardColumns<T extends Pick<Order, "status" | "total" | "createdAtUtc">>(orders: readonly T[]): { status: OrderStatus; orders: T[]; total: number }[] {
  return BOARD_STATUSES.map((status) => {
    const list = orders.filter((order) => orderStatusKey(order.status) === status).sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc));
    return { status, orders: list, total: list.reduce((sum, order) => sum + order.total, 0) };
  });
}
