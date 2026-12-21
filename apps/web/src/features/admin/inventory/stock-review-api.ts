import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type ReturnStockReviewEntry = Schemas["ReturnStockReviewEntry"];
export type ReturnRelistResult = Schemas["ReturnRelistResult"];

export const fetchStockReview = (page: number) =>
  required(unwrap(browserApi().GET("/api/v1/admin/retail/returns/stock-review", { params: { query: { page, pageSize: 50 } } })));

export const fetchRelistOptions = (id: string) =>
  required(unwrap(browserApi().GET("/api/v1/admin/retail/returns/{id}/relist-options", { params: { path: { id } } })));

export const relistReturn = (id: string, body: Schemas["ReturnRelistRequest"]) =>
  required(unwrap(browserApi().POST("/api/v1/admin/retail/returns/{id}/relist", { params: { path: { id } }, body })));
