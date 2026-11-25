import { multipart, type Schemas, unwrap } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import { buildTree } from "./category-rules";

export type Category = Schemas["CategoryView"];
export type CategoryInput = Schemas["CategoryInput"];
export type SpecDefinition = Schemas["SpecDefinition"];

const api = () => browserApi();

/** The categories as a tree (the endpoint returns them flat). */
export const fetchCategories = async () => buildTree(await required(unwrap(api().GET("/api/v1/admin/catalog/categories"))));

export const createCategory = (input: CategoryInput) =>
  required(unwrap(api().POST("/api/v1/admin/catalog/categories", { body: input })));

export const updateCategory = (id: string, input: CategoryInput) =>
  required(unwrap(api().PUT("/api/v1/admin/catalog/categories/{id}", { params: { path: { id } }, body: input })));

export const saveCategorySpecs = (id: string, specs: SpecDefinition[], rowVersion: number) =>
  required(unwrap(api().PUT("/api/v1/admin/catalog/categories/{id}/specs", { params: { path: { id } }, body: { specs, rowVersion } })));

/** The category's spec fields with the inherited ones (the public read; the admin forms build their spec inputs from it). */
export const fetchCategorySpecs = (id: string) =>
  required(unwrap(api().GET("/api/v1/catalog/categories/{id}/specs", { params: { path: { id } } })));

export const uploadCategoryImage = (id: string, file: File) => {
  const form = new FormData();
  form.set("image", file);
  return required(unwrap(api().POST("/api/v1/admin/catalog/categories/{id}/image", { params: { path: { id } }, ...multipart(form) })));
};

export const deleteCategoryImage = (id: string) =>
  required(unwrap(api().DELETE("/api/v1/admin/catalog/categories/{id}/image", { params: { path: { id } } })));

/** The categories under one parent (null = the top level) in this order, every one of them once; the API refuses a list that is out of date. */
export const reorderCategories = (parentId: string | null, ids: string[]) =>
  unwrap(api().PUT("/api/v1/admin/catalog/categories/order", { body: { parentId, ids } }));
