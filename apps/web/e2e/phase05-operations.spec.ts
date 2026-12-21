import { expect, test } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { getJson, postJson, latestCode } from "./support/api";
import { ar } from "./support/copy";
import { BASE_URL, OWNER_EMAIL } from "./support/env";
import { receiveNewPart } from "./support/purchase";
import { uniquePhone } from "./support/names";
import { toItemForm, toUpdateRequest } from "../src/features/admin/inventory/inventory-rules";

const stock = "/api/v1/admin/retail/stock-items";
const offers = "/api/v1/admin/content/offers";
type Item = Schemas["StockItemAdminView"];
test.skip(!process.env.E2E_PREVIEW_KEY || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
  "Requires an isolated preview with test purchases and email delivery.");

test("the cashier reviews a real price conflict and only one unit is sold", async ({ page, request }) => {
  const { code } = await receiveNewPart(page, { quantity: 2, paid: 2000 });
  const target = (await getJson<{ items: Item[] }>(request, stock + "?search=" + code)).items[0]!;
  const path = stock + "/" + target.id;
  const item = await getJson<Item>(request, path);
  const t = ar.admin.pos;
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/cashier");
  await page.getByRole("searchbox", { name: t.picker.search }).fill(code);
  await page.getByRole("listitem").filter({ hasText: code }).getByRole("button", { name: t.picker.add }).click();
  await button(t.mobile.openCart).click();
  await page.getByLabel(t.customer.name, { exact: true }).fill("عميل المراجعة");
  await page.getByLabel(t.customer.phone, { exact: true }).fill(uniquePhone());
  await button(t.mobile.review).click();
  await button(t.payments.fill).click();

  const sale = "**/api/v1/admin/retail/pos/sales";
  const confirm = button(t.summary.confirm);
  await page.route(sale, async route => {
    const csrf = await getJson<{ requestToken: string }>(request, "/api/v1/identity/antiforgery");
    const result = await request.put(path, {
      data: { ...toUpdateRequest(toItemForm(item), item), price: item.price + 100 },
      headers: { "X-CSRF-TOKEN": csrf.requestToken }
    });
    expect(result.ok()).toBe(true);
    await route.continue();
  }, { times: 1 });
  const first = page.waitForResponse(sale);
  await confirm.click();
  const conflict = await first;
  expect(conflict.status()).toBe(409);
  expect((await conflict.json()).code).toBe("PRICE_CHANGED");
  await expect(button(t.summary.acceptPrice)).toBeVisible();
  await expect(confirm).toBeDisabled();
  expect((await getJson<Item>(request, path)).availableCount).toBe(2);
  await button(t.payments.fill).click();
  await button(t.summary.acceptPrice).click();
  await confirm.click();
  await expect(page.getByRole("heading", { name: t.sold.confirmed })).toBeVisible();
  expect((await getJson<Item>(request, path)).availableCount).toBe(1);
});

test("owner reviews a bounded loss, verifies identity and remains on the approved draft", async ({ page, request }) => {
  const { code } = await receiveNewPart(page);
  const item = (await getJson<{ items: Item[] }>(request, stock + "?search=" + code)).items[0]!;
  const draft = await postJson<Schemas["OfferView"]>(request, offers, {
    titleAr: "تصفية " + code, titleEn: "Clearance " + code, priority: 2,
    startsAtUtc: new Date(Date.now() - 60000).toISOString(), endsAtUtc: new Date(Date.now() + 3600000).toISOString(),
    allowBelowCostDraft: true, items: [{ itemKind: "StockItem", productId: item.id, offerPrice: 950 }]
  });
  const t = ar.admin.offers;
  const auth = ar.account.stepUp;
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/offers?id=" + draft.id);
  await button(t.loss.preview).click();
  await expect(button(t.actions.publish)).toBeDisabled();
  const reason = page.getByLabel(t.loss.reason);
  await reason.fill("سبب");
  await expect(button(t.loss.approve)).toBeDisabled();
  await reason.fill("تصفية نهاية الموسم");
  await button(t.loss.approve).click();
  const before = await latestCode(request, OWNER_EMAIL);
  await button(auth.send).click();
  let otp = "";
  await expect.poll(async () => {
    const current = await latestCode(request, OWNER_EMAIL);
    if (current && current.expiresAtUtc !== before?.expiresAtUtc) otp = current.code;
    return otp.length;
  }, { timeout: 12000 }).toBe(6);
  await page.locator("input[name=stepUpCode]").fill(otp);
  await button(auth.confirm).click();
  await expect(page.getByText(t.loss.approved, { exact: false })).toBeVisible();
  await expect(button(t.actions.publish)).toBeEnabled();
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(360);
  const saved = (await getJson<Schemas["OfferView"][]>(request, offers)).find(row => row.id === draft.id);
  expect(saved?.status).toBe("Draft");
  expect(saved?.belowCostApproved).toBe(true);
});
