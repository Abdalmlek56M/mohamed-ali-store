import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import type { StorefrontLayout } from "@/lib/storefront-layout";

export type CustomizerAdminView = Schemas["StorefrontCustomizerAdminView"];
export type CustomizerRevision = Schemas["StorefrontLayoutRevisionSummary"];
export type PickerStoreItem = Schemas["StoreItemCard"];
export type PickerCategory = Schemas["CategoryView"];

const api = () => browserApi();

export const fetchCustomizer = () =>
  required(unwrap(api().GET("/api/v1/admin/storefront/customizer")));

export const saveCustomizerDraft = (config: StorefrontLayout, rowVersion: number) =>
  required(unwrap(api().PUT("/api/v1/admin/storefront/customizer/draft", { body: { config, rowVersion } })));

export const discardCustomizerDraft = (rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/storefront/customizer/draft/discard", { body: { rowVersion } })));

export const publishCustomizer = (config: StorefrontLayout, note: string | null, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/storefront/customizer/publish", { body: { config, note, rowVersion } })));

export const rollbackCustomizer = (targetVersion: number, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/storefront/customizer/rollback", { body: { targetVersion, rowVersion } })));

export const fetchPickerCategories = () =>
  required(unwrap(api().GET("/api/v1/catalog/categories")));

export const searchStoreItemsForPicker = async (search: string): Promise<PickerStoreItem[]> => {
  const page = await required(unwrap(api().GET("/api/v1/store/items", {
    params: { query: { search: search.trim() || undefined, page: 1, pageSize: 12 } }
  })));
  return page.items;
};
