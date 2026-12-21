import { multipart, unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import { mediaFields, type MediaDraft } from "./media-rules";

export type MediaAsset = Schemas["ContentMediaAssetView"];
const root = "/api/v1/admin/media/assets";

export function listMedia(search: string, page: number, signal: AbortSignal) {
  return required(unwrap(browserApi().GET(root, { params: { query: { search, page, pageSize: 12 } }, signal })));
}

export function listUsages(id: string, signal: AbortSignal) {
  return required(unwrap(browserApi().GET("/api/v1/admin/media/assets/{id}/usages", { params: { path: { id } }, signal })));
}

export function createMedia(file: File, draft: MediaDraft) {
  const form = new FormData();
  form.set("image", file);
  for (const [field, value] of Object.entries(mediaFields(draft))) form.set(field, value);
  return required(unwrap(browserApi().POST(root, multipart(form))));
}

export function updateMedia({ id, rowVersion }: MediaAsset, draft: MediaDraft) {
  return required(unwrap(browserApi().PUT("/api/v1/admin/media/assets/{id}", {
    params: { path: { id } }, body: { ...mediaFields(draft), rowVersion }
  })));
}

export function replaceMedia({ id, rowVersion }: MediaAsset, file: File) {
  const form = new FormData();
  form.set("image", file);
  return required(unwrap(browserApi().POST("/api/v1/admin/media/assets/{id}/replace", {
    params: { path: { id }, query: { rowVersion } }, ...multipart(form)
  })));
}

export function trashMedia({ id, rowVersion }: MediaAsset) {
  return unwrap(browserApi().DELETE("/api/v1/admin/media/assets/{id}", {
    params: { path: { id }, query: { rowVersion } }
  }));
}
