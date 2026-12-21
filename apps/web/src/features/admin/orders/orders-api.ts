import { ApiError, unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type Order = Schemas["OrderView"];
export type OrderDetail = Schemas["AdminOrderDetailView"];
export type OrderUnit = Schemas["AdminOrderUnitView"];

const api = () => browserApi();
const path = (id: string) => ({ params: { path: { id } } });

/** The newest 300 orders (all channels), optionally of one status; search and channel are filtered on the page. */
export const fetchOrders = (status: string) =>
  required(unwrap(api().GET("/api/v1/admin/retail/orders", { params: { query: { status: status || undefined } } })));

export const fetchOrder = (id: string, signal?: AbortSignal) =>
  required(unwrap(api().GET("/api/v1/admin/retail/orders/{id}", { ...path(id), signal, cache: "no-store" })));

export const isSerialConflict = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status === 409 && error.problem.code === "SERIAL_REASON_REQUIRED";

export type SerialExceptions = NonNullable<Schemas["OrderStatusRequest"]["missingSerialReasons"]>;

export const setOrderStatus = (id: string, status: string, notes: string | null, rowVersion: number, reasons?: SerialExceptions) =>
  required(unwrap(api().POST("/api/v1/admin/retail/orders/{id}/status", {
    ...path(id), body: { status, notes, rowVersion, ...(status === "Delivered" && reasons?.length ? { missingSerialReasons: reasons } : {}) }
  })));

export const completeOrder = (id: string, notes: string | null, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/retail/orders/{id}/complete", { ...path(id), body: { notes, rowVersion } })));

export type OrderPaymentBody = Schemas["OrderPaymentRequest"];

export type PickupCashAccount = Schemas["CashAccountOptionView"];
export const fetchPickupCashAccounts = () =>
  required(unwrap(api().GET("/api/v1/admin/retail/orders/pickup-cash-accounts", { cache: "no-store" })));

export type RefundAttempt = Schemas["PreDeliveryRefundRequest"] & { reason: string; idempotencyKey: string };

export const refundBeforeDelivery = (id: string, body: RefundAttempt, headers: Record<string, string>) =>
  required(unwrap(api().POST("/api/v1/admin/retail/orders/{id}/pre-delivery-refund", { ...path(id), headers, body })));

export const addOrderPayment = (id: string, body: OrderPaymentBody & { idempotencyKey: string }) =>
  required(unwrap(api().POST("/api/v1/admin/retail/orders/{id}/payments", { ...path(id), body })));

export const setPaymentStatus = (id: string, paymentStatus: string, notes: string | null, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/retail/orders/{id}/payment", { ...path(id), body: { paymentStatus, notes, rowVersion } })));

export const waivePayment = (id: string, reason: string, rowVersion: number, headers: Record<string, string>) =>
  required(unwrap(api().POST("/api/v1/admin/retail/orders/{id}/payment/waive", { ...path(id), headers, body: { reason, rowVersion } })));

export const waiveDeposit = (id: string, reason: string, rowVersion: number, headers: Record<string, string>) =>
  required(unwrap(api().POST("/api/v1/admin/retail/orders/{id}/deposit/waive", { ...path(id), headers, body: { reason, rowVersion } })));

export const updateOrderContact = (id: string, body: Schemas["OrderCustomerContactUpdateRequest"]) =>
  required(unwrap(api().PUT("/api/v1/admin/retail/orders/{id}/customer-contact", { ...path(id), body })));

export const setShipping = (id: string, courierName: string | null, waybillNumber: string | null, rowVersion: number) =>
  required(unwrap(api().PUT("/api/v1/admin/retail/orders/{id}/shipping", { ...path(id), body: { courierName, waybillNumber, rowVersion } })));

/** `hours` restarts the hold from now; null keeps the current end and only changes what happens when it ends. */
export const setReservation = (id: string, hours: number | null, autoRelease: boolean, rowVersion: number) =>
  required(unwrap(api().PUT("/api/v1/admin/retail/orders/{id}/reservation", { ...path(id), body: { hours, autoRelease, rowVersion } })));

/** Records that the store could not reach the customer; the server emails them (order details and tracking link). */
export const markCustomerUnreachable = (id: string, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/retail/orders/{id}/unreachable", { ...path(id), body: { rowVersion } })));

/** The order's invoice (issued when it is delivered); its `accessToken` opens the public page `/i/{token}`. */
export const fetchOrderInvoice = (id: string) =>
  required(unwrap(api().GET("/api/v1/admin/retail/orders/{id}/invoice", path(id))));

/** The blacklist list and removal are shared with the customer page. */
export { fetchBlacklist, removeFromBlacklist, type BlacklistEntry } from "../customers/customers-api";

/** Blacklists the order's customer (phone, email and address are copied from the order). */
export const blacklistOrderCustomer = (orderId: string, reason: string) =>
  required(unwrap(api().POST("/api/v1/admin/retail/blacklist", {
    body: { orderId, name: null, phone: null, email: null, address: null, reason }
  })));

/** Same-origin private URL for the customer's uploaded transfer receipt (session cookie applies). */
export const orderTransferReceiptUrl = (id: string) => `/api/v1/admin/retail/orders/${encodeURIComponent(id)}/transfer-receipt`;

/** Admin or shipping staff approves or rejects the customer's uploaded transfer receipt. */
export const reviewOrderTransferReceipt = (id: string, approved: boolean, note: string | null, rowVersion: number): Promise<Order> =>
  required(unwrap(api().POST("/api/v1/admin/retail/orders/{id}/transfer-receipt/review", {
    ...path(id),
    body: { approved, note, rowVersion }
  }))) as Promise<Order>;
