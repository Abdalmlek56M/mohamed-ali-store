import { expect, test } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { postJson } from "./support/api";
import { ar } from "./support/copy";
import { BASE_URL } from "./support/env";
import { uniqueName, uniquePhone } from "./support/names";
import { receiveNewPart } from "./support/purchase";

test("mobile cashier retries the same supplier sale when the first success response is lost", async ({ page }) => {
  test.skip(!process.env.E2E_PREVIEW_KEY || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
    "Disposable local preview only");
  test.setTimeout(90_000);
  const { code } = await receiveNewPart(page, { serial: `QA-${crypto.randomUUID()}` });
  const name = uniqueName("QA Supplier");
  const phone = uniquePhone();
  const sellers = "/api/v1/admin/purchasing/sellers";
  const supplier = await postJson<Schemas["SellerView"]>(page.request, sellers, { kind: "Person", name, phone });
  await postJson(page.request, `${sellers}/${supplier.id}/link-person`, { createNewPerson: true, rowVersion: supplier.rowVersion });
  const results: { key?: string; saleId: string; status: number; supplierId?: string | null }[] = [];
  await page.route("**/api/v1/admin/retail/pos/sales", async (route) => {
    const request = route.request();
    const response = await route.fetch();
    const body = request.postDataJSON() as Schemas["PosSaleRequest"];
    const sale = await response.json() as Schemas["OrderView"];
    results.push({
      key: request.headers()["idempotency-key"], saleId: sale.id, status: response.status(), supplierId: body.supplierId
    });
    if (results.length === 1 && response.ok()) await route.abort("failed");
    else await route.fulfill({ response });
  });
  const pos = ar.admin.pos;
  const choose = pos.customer.supplier;
  const button = (label: string) => page.getByRole("button", { name: label, exact: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/cashier");
  await page.getByRole("searchbox", { name: pos.picker.search }).fill(code);
  await page.getByRole("listitem").filter({ hasText: code }).getByRole("button", { name: pos.picker.add }).click();
  await button(pos.mobile.openCart).click();
  await button(choose.open).click();
  await page.getByLabel(choose.query).fill(phone);
  await button(choose.search).click();
  await page.getByRole("list", { name: choose.results }).getByRole("button", { name: new RegExp(phone) }).click();
  await expect(page.getByRole("status").filter({ hasText: name })).toBeVisible();
  await button(pos.mobile.review).click();
  await button(pos.payments.fill).click();
  await button(pos.summary.confirm).click();
  await expect(page.getByRole("alert").filter({ hasText: pos.retrySale.title })).toBeVisible();
  await button(pos.retrySale.action).click();
  await page.getByRole("dialog").getByRole("button", { name: pos.retrySale.action, exact: true }).click();
  await expect(page.getByRole("heading", { name: pos.sold.confirmed })).toBeVisible();
  expect(results).toHaveLength(2);
  expect(results[0]).toEqual({ key: expect.any(String), saleId: expect.any(String), status: 200, supplierId: supplier.id });
  expect(results[1]).toEqual(results[0]);
  expect(await page.locator("html").evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
});
