import { createReadStream } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { expect, type APIRequestContext } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { getJson } from "./api";

/** The preview starts with no uploaded photos. Use one native preview product, not placeholder keys. */
export async function catalogImageTraffic(api: APIRequestContext, base: URL) {
  const root = "/api/v1/admin/retail/stock-items";
  const code = "MA-0002";
  const result = await getJson<{ items: Schemas["StockItemAdminView"][] }>(api, root + "?search=" + code);
  const row = result.items.find(x => x.code === code);
  if (!row) throw new Error("Missing preview stock item");
  const { requestToken } = await getJson<{ requestToken: string }>(api, "/api/v1/identity/antiforgery");
  for (const file of ["gpu-v2.png", "cpu-v2.png", "ram-v2.png"].slice(row.photos.length)) {
    const response = await api.post(root + "/" + row.id + "/photos", {
      headers: { "X-CSRF-TOKEN": requestToken },
      multipart: { image: createReadStream(new URL("../../public/images/categories/" + file, import.meta.url)) }
    });
    expect(response.status()).toBe(200);
  }
  const detail = await getJson<Schemas["StoreItemDetail"]>(api, "/api/v1/store/items/" + code);
  const files = detail.photos.flatMap(photo => [photo.storageKey, photo.thumbnailStorageKey]);
  expect(new Set(files).size).toBe(6);
  return async () => {
    const ms: number[] = [];
    let bytes = 0;
    for (let round = 0; round < 20; round++) {
      await delay(750);
      await Promise.all(files.map(async file => {
        const start = performance.now();
        const res = await fetch(base.origin + "/api/v1/catalog/media/" + file, {
          redirect: "error", signal: AbortSignal.timeout(10000),
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toContain("image/webp");
        expect(res.headers.get("cache-control")).toContain("immutable");
        const data = Buffer.from(await res.arrayBuffer());
        expect(data.toString("ascii", 8, 12)).toBe("WEBP");
        ms.push(performance.now() - start);
        bytes += data.byteLength;
      }));
    }
    ms.sort((a, b) => a - b);
    console.log("A14 media", { requests: ms.length, bytes, p95Ms: ms[Math.ceil(0.95 * ms.length) - 1] });
  };
}
