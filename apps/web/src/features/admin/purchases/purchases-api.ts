import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type Purchase = Schemas["PurchaseView"];
export type PurchaseListItem = Schemas["PurchaseListItem"];
export type PurchaseOwedSummary = Schemas["PurchaseOwedSummary"];
export type PurchaseLineView = Schemas["PurchaseLineView"];
export type PurchaseRequest = Schemas["PurchaseRequest"];
export type PurchaseLineRequest = Schemas["PurchaseLineRequest"];
export type PurchaseReceived = Schemas["PurchaseReceived"];
export type Seller = Schemas["SellerView"];
export type SellerSummary = Schemas["SellerSummary"];
export type SellerRequest = Schemas["SellerRequest"];
export type ModelSuggestion = Schemas["ModelNameSuggestion"];

const api = () => browserApi();
const path = (id: string) => ({ params: { path: { id } } });

export interface PurchaseQuery {
  status?: string;
  q?: string;
  /** Only received purchases that are not fully paid. */
  owed?: boolean;
  page: number;
}

export const fetchPurchases = (query: PurchaseQuery) =>
  required(unwrap(api().GET("/api/v1/admin/purchasing/purchases", { params: { query } })));

export const fetchPurchaseOwedSummary = () => required(unwrap(api().GET("/api/v1/admin/purchasing/purchases/owed-summary")));

export const fetchPurchase = (id: string) => required(unwrap(api().GET("/api/v1/admin/purchasing/purchases/{id}", path(id))));

export const createPurchase = (body: PurchaseRequest) =>
  required(unwrap(api().POST("/api/v1/admin/purchasing/purchases", { body })));

export const updatePurchase = (id: string, body: PurchaseRequest) =>
  required(unwrap(api().PUT("/api/v1/admin/purchasing/purchases/{id}", { ...path(id), body })));

export const receivePurchase = (purchase: Purchase, idempotencyKey: string, lines?: Schemas["PurchaseReceiveRequest"]["lines"]) =>
  required(unwrap(api().POST("/api/v1/admin/purchasing/purchases/{id}/receive", {
    ...path(purchase.id), body: { rowVersion: purchase.rowVersion, idempotencyKey, lines }
  })));

export const closePurchaseRemainder = (purchase: Purchase) =>
  required(unwrap(api().POST("/api/v1/admin/purchasing/purchases/{id}/cancel-remaining", {
    ...path(purchase.id), body: { rowVersion: purchase.rowVersion }
  })));

export const postBill = (purchase: Purchase) =>
  required(unwrap(api().POST("/api/v1/admin/purchasing/purchases/{id}/post-bill", {
    ...path(purchase.id), body: { rowVersion: purchase.rowVersion }
  })));

export const paySeller = (purchase: Purchase, payment: {
  amount: number; method: string; moneyAccountId: string | null; reference: string | null; idempotencyKey: string;
}) => required(unwrap(api().POST("/api/v1/admin/purchasing/purchases/{id}/payments", {
  ...path(purchase.id), body: { ...payment, rowVersion: purchase.rowVersion }
})));

export const cancelPurchase = (id: string, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/purchasing/purchases/{id}/cancel", { ...path(id), body: { rowVersion } })));

/** Sellers by phone (any spelling) or by name/phone text. */
export const findSellers = (query: { phone?: string; q?: string }, signal?: AbortSignal) =>
  required(unwrap(api().GET("/api/v1/admin/purchasing/sellers", { params: { query }, signal })));

export const fetchSeller = (id: string) => required(unwrap(api().GET("/api/v1/admin/purchasing/sellers/{id}", path(id))));

export const createSeller = (body: SellerRequest) => required(unwrap(api().POST("/api/v1/admin/purchasing/sellers", { body })));

export const updateSeller = (id: string, body: SellerRequest) =>
  required(unwrap(api().PUT("/api/v1/admin/purchasing/sellers/{id}", { ...path(id), body })));

/** Model names from stock and the catalog that look like what is typed (a hint, never forced). */
export const suggestModels = (q: string, categoryId: string | undefined) =>
  required(unwrap(api().GET("/api/v1/admin/retail/models/suggest", { params: { query: { q, categoryId } } })));

export const supplierCredits = (sellerId: string, page: number, signal: AbortSignal) =>
  required(unwrap(api().GET("/api/v1/admin/purchasing/sellers/{id}/credits", {
    params: { path: { id: sellerId }, query: { page, pageSize: 25 } }, signal, cache: "no-store"
  })));

export const applySupplierCredit = (purchase: Purchase, amount: number, idempotencyKey: string) =>
  required(unwrap(api().POST("/api/v1/admin/purchasing/purchases/{id}/apply-credit", {
    ...path(purchase.id), body: { amount, rowVersion: purchase.rowVersion, idempotencyKey }
  })));
