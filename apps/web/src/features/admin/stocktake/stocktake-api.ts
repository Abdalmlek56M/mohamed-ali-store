import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type StocktakeSummary = Schemas["StocktakeSummaryView"];
export type StocktakeDetail = Schemas["StocktakeDetailView"];
export type StocktakeScan = Schemas["StocktakeScanView"];
export type StocktakeMissingUnit = Schemas["StocktakeMissingUnitView"];
export type StocktakeScanResult = Schemas["StocktakeScanResult"];

const api = () => browserApi();
const path = (id: string) => ({ params: { path: { id } } });

export const fetchStocktakes = () =>
  required(unwrap(api().GET("/api/v1/admin/retail/stocktakes")));

export const createStocktake = (title: string | null, notes: string | null) =>
  required(unwrap(api().POST("/api/v1/admin/retail/stocktakes", { body: { title, notes } })));

export const fetchStocktakeDetail = (id: string) =>
  required(unwrap(api().GET("/api/v1/admin/retail/stocktakes/{id}", path(id))));

export const scanStocktake = (id: string, code: string | null, unitId?: string | null) =>
  required(unwrap(api().POST("/api/v1/admin/retail/stocktakes/{id}/scan", { ...path(id), body: { code, unitId: unitId ?? null } })));

export const removeStocktakeScan = (id: string, scanId: string) =>
  unwrap(api().DELETE("/api/v1/admin/retail/stocktakes/{id}/scans/{scanId}", { params: { path: { id, scanId } } }));

export const completeStocktake = (id: string, notes: string | null, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/retail/stocktakes/{id}/complete", { ...path(id), body: { notes, rowVersion } })));

export const cancelStocktake = (id: string, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/retail/stocktakes/{id}/cancel", { ...path(id), body: { rowVersion } })));

export const stocktakeExportHref = (id: string, format: "xlsx" | "csv" | "xml") =>
  `/api/v1/admin/retail/stocktakes/${id}/export?format=${format}`;

export const datasetExportHref = (dataset: string, format: "xlsx" | "csv" | "xml") =>
  `/api/v1/admin/system/export/${dataset}?format=${format}`;
