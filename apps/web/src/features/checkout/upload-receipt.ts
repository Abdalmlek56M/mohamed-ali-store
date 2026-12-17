import { multipart, unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

/** Uploads a transfer receipt image for a placed order using its public tracking token; returns the updated tracking view or null on failure. */
export async function uploadOrderTransferReceipt(token: string, file: File): Promise<Schemas["TrackingView"] | null> {
  try {
    const form = new FormData();
    form.set("image", file);
    return (await required(
      unwrap(browserApi().POST("/api/v1/track/{token}/transfer-receipt", { params: { path: { token } }, ...multipart(form) }))
    )) as Schemas["TrackingView"];
  } catch {
    return null;
  }
}
