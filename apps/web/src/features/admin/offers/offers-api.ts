import { ApiError, unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type Offer = Schemas["OfferView"];
export type OfferInput = Schemas["OfferInput"];
export type OfferUpdateRequest = Schemas["OfferUpdateRequest"];
export type OfferItemView = Schemas["OfferItemView"];
export type ProductSummary = Schemas["ProductSummaryView"];
export type OfferStockItem = Schemas["StockItemAdminView"];
export type OfferAssembly = Schemas["AssemblyView"];

const api = () => browserApi();

export const fetchOffers = () => required(unwrap(api().GET("/api/v1/admin/content/offers")));

export const fetchProducts = (search: string, page: number, signal: AbortSignal) =>
  required(unwrap(api().GET("/api/v1/admin/catalog/products/paged", {
    params: { query: { search, page, pageSize: 8, status: "Published" } }, signal
  })));

export const fetchOfferStockItems = (search: string, page: number, signal: AbortSignal) =>
  required(unwrap(api().GET("/api/v1/admin/retail/stock-items", {
    params: { query: { search, page, pageSize: 8, hidden: false } }, signal
  })));

export const fetchOfferAssemblies = (signal: AbortSignal) =>
  required(unwrap(api().GET("/api/v1/admin/retail/assemblies", { signal })));

export const createOffer = (input: OfferInput) =>
  required(unwrap(api().POST("/api/v1/admin/content/offers", { body: input })));

export const updateOffer = (id: string, input: OfferUpdateRequest) =>
  required(unwrap(api().PUT("/api/v1/admin/content/offers/{id}", { params: { path: { id } }, body: input })));

export const publishOffer = (id: string, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/content/offers/{id}/publish", { params: { path: { id } }, body: { rowVersion } })));

export const unpublishOffer = (id: string, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/content/offers/{id}/unpublish", { params: { path: { id } }, body: { rowVersion } })));

export const cancelOffer = (id: string, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/content/offers/{id}/cancel", { params: { path: { id } }, body: { rowVersion } })));

export type CostImpact = Schemas["OfferBelowCostImpactView"];

export function needsCostPreview(error: unknown) {
  if (!(error instanceof ApiError) || !("code" in error.problem)) return false;
  return (error.status === 409 && error.problem.code === "BELOW_COST_SCOPE_CHANGED") ||
    (error.status === 400 && error.problem.code === "BELOW_COST_PREVIEW_REQUIRED");
}

export const previewCostImpact = (id: string) =>
  required(unwrap(api().GET("/api/v1/admin/content/offers/{id}/below-cost-preview", {
    params: { path: { id } }, cache: "no-store"
  })));

export const approveCostImpact = (id: string, body: Schemas["OfferBelowCostApprovalRequest"], headers: Record<string, string>) =>
  required(unwrap(api().POST("/api/v1/admin/content/offers/{id}/approve-below-cost", {
    params: { path: { id } }, body, headers
  })));
