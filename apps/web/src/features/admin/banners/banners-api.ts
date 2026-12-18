import { multipart, unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type StoreBanner = Schemas["StoreBannerView"];
export type StoreBannerInput = Schemas["StoreBannerInput"];
export type StoreBannerUpdateRequest = Schemas["StoreBannerUpdateRequest"];

const api = () => browserApi();

export const fetchBanners = () =>
  required(unwrap(api().GET("/api/v1/admin/content/banners")));

export const createBanner = (body: StoreBannerInput) =>
  required(unwrap(api().POST("/api/v1/admin/content/banners", { body })));

export const updateBanner = (id: string, body: StoreBannerUpdateRequest) =>
  required(unwrap(api().PUT("/api/v1/admin/content/banners/{id}", { params: { path: { id } }, body })));

export const deleteBanner = (id: string) =>
  unwrap(api().DELETE("/api/v1/admin/content/banners/{id}", { params: { path: { id } } }));

export const reorderBanners = (orderedIds: string[]) =>
  required(unwrap(api().POST("/api/v1/admin/content/banners/reorder", { body: { orderedIds } })));

export const uploadBannerImage = (id: string, file: File) => {
  const form = new FormData();
  form.set("image", file);
  return required(unwrap(api().PUT("/api/v1/admin/content/banners/{id}/image", {
    params: { path: { id } },
    ...multipart(form)
  })));
};

export const removeBannerImage = (id: string) =>
  required(unwrap(api().DELETE("/api/v1/admin/content/banners/{id}/image", { params: { path: { id } } })));

export const uploadBannerMobileImage = (id: string, file: File) => {
  const form = new FormData();
  form.set("image", file);
  return required(unwrap(api().PUT("/api/v1/admin/content/banners/{id}/mobile-image", {
    params: { path: { id } },
    ...multipart(form)
  })));
};

export const removeBannerMobileImage = (id: string) =>
  required(unwrap(api().DELETE("/api/v1/admin/content/banners/{id}/mobile-image", { params: { path: { id } } })));
