import { createReadStream } from "node:fs";
import { expect, type Page } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { getJson } from "./api";
import { uniqueName } from "./names";
import { receiveNewPart } from "./purchase";

/** On an isolated preview, receive a unit and give it the three photos needed for public ordering. */
export async function receivePublishedUnit(owner: Page) {
  const { model, code } = await receiveNewPart(owner, { serial: uniqueName("QA") });
  const link = owner.getByRole("status").getByRole("link", { name: new RegExp(model) });
  const href = await link.getAttribute("href");
  const id = href?.match(/\/admin\/inventory\/([\da-f-]{36})$/i)?.[1];
  if (!href || !id) throw new Error("Missing stock link for the isolated preview receipt.");

  const apiPath = `/api/v1/admin/retail/stock-items/${id}`;
  const { requestToken } = await getJson<{ requestToken: string }>(owner.request, "/api/v1/identity/antiforgery");
  for (const file of ["gpu-v2.png", "cpu-v2.png", "ram-v2.png"]) {
    const response = await owner.request.post(`${apiPath}/photos`, {
      headers: { "X-CSRF-TOKEN": requestToken },
      multipart: { image: createReadStream(new URL(`../../public/images/categories/${file}`, import.meta.url)) }
    });
    expect(response.ok(), `Upload fixture image ${file}`).toBe(true);
  }
  const item = await getJson<Schemas["StoreItemDetail"]>(owner.request, `/api/v1/store/items/${code}`);
  expect(item.available).toBe(1);
  return { item, apiPath, href };
}
