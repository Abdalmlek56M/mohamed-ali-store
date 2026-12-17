import { multipart, type Schemas, unwrap } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { refreshCatalogCache } from "@/lib/api/refresh-store";
import { required } from "@/lib/api/required";

/** Temporary extension until `backend-finance` merges `maxDisplayedCount` into the generated OpenAPI schema. */
export type WithDisplayCap<T> = T & { maxDisplayedCount?: number | null };

export type StockItem = WithDisplayCap<Schemas["StockItemAdminView"]>;
export type StockUnit = Schemas["StockUnitView"];
export type StockItemUpdateRequest = WithDisplayCap<Schemas["StockItemUpdateRequest"]>;

const api = () => browserApi();
const path = (id: string) => ({ params: { path: { id } } });

export interface StockItemQuery {
  search?: string;
  categoryId?: string;
  condition?: string;
  hidden?: boolean;
  inStock?: boolean;
  page: number;
}

export const fetchStockItems = (query: StockItemQuery): Promise<{ items: StockItem[]; page: number; pageSize: number; total: number }> =>
  required(unwrap(api().GET("/api/v1/admin/retail/stock-items", { params: { query } })));

export const fetchStockItem = (id: string): Promise<StockItem> =>
  required(unwrap(api().GET("/api/v1/admin/retail/stock-items/{id}", path(id))));

/** What a visitor sees follows the change at once: the store's cached catalog is expired after the API accepted it (a failure there never fails the change). */
async function thenRefreshStore<T>(change: Promise<T>): Promise<T> {
  const result = await change;
  await refreshCatalogCache().catch(() => false);
  return result;
}

export const updateStockItem = (id: string, body: StockItemUpdateRequest) =>
  thenRefreshStore(required(unwrap(api().PUT("/api/v1/admin/retail/stock-items/{id}", { ...path(id), body }))));

export const setItemsHidden = (ids: string[], hidden: boolean) =>
  thenRefreshStore(required(unwrap(api().POST("/api/v1/admin/retail/stock-items/visibility", { body: { ids, hidden } }))));

export const restockStockItem = (id: string, body: { quantity: number; unitCost: number; source: string | null; serialNumbers?: string[] | null }) =>
  thenRefreshStore(required(unwrap(api().POST("/api/v1/admin/retail/stock-items/{id}/restock", { ...path(id), body }))));

export const uploadStockPhoto = (id: string, file: File) => {
  const form = new FormData();
  form.set("image", file);
  return thenRefreshStore(required(unwrap(api().POST("/api/v1/admin/retail/stock-items/{id}/photos", { ...path(id), ...multipart(form) }))));
};

export const deleteStockPhoto = (id: string, storageKey: string) =>
  thenRefreshStore(unwrap(api().DELETE("/api/v1/admin/retail/stock-items/{id}/photos", { params: { path: { id }, query: { storageKey } } })));

/** Saves the photos in this order (every storage key once); the first is the main photo. */
export const reorderStockPhotos = (id: string, storageKeys: string[]) =>
  required(unwrap(api().PUT("/api/v1/admin/retail/stock-items/{id}/photos/order", { ...path(id), body: { storageKeys } })));

/** `partnerId` null removes the partner from the unit; `percent` null uses the partner's default. */
export const setUnitPartner = (unitId: string, partnerId: string | null, percent: number | null, rowVersion: number) =>
  required(unwrap(api().PUT("/api/v1/admin/retail/units/{id}/partner", { ...path(unitId), body: { partnerId, percent, rowVersion } })));

/** Leaves one unit out of the stock value, or counts it again. */
export const setUnitExcluded = (unitId: string, excluded: boolean) =>
  required(unwrap(api().PUT("/api/v1/admin/retail/units/{id}/stock-value", { ...path(unitId), body: { excluded } })));

/** Assigns, updates, or clears the serial number of one inventory unit. */
export const setUnitSerial = (unitId: string, serialNumber: string | null) =>
  required(unwrap(api().PUT("/api/v1/admin/retail/units/{id}/serial", { ...path(unitId), body: { serialNumber } })));

/** The warranty labels from the store settings (needs `System.StoreSettings`). */
export const fetchWarrantyLabels = async () =>
  (await required(unwrap(api().GET("/api/v1/admin/storefront/settings")))).warrantyOptions.options?.flatMap((option) => (option.label ? [option.label] : [])) ?? [];
