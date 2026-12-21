import { createReadStream } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { getJson, newApi } from "./support/api";
import { ar } from "./support/copy";
import { BASE_URL, OWNER_EMAIL, SIGNED_OUT } from "./support/env";
import { uniqueEmail, uniqueName, uniquePhone } from "./support/names";
import { sellAtCounter } from "./support/pos";
import { receiveNewPart } from "./support/purchase";
import { signIn } from "./support/sign-in";

// Use --no-deps against a pre-seeded disposable preview. The fixture creates a receipt and a real sale.
test.use({ storageState: SIGNED_OUT, actionTimeout: 10_000 });
test.skip(process.env.P12_ISOLATED !== "1" || !process.env.E2E_PREVIEW_KEY ||
  !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Isolated Phase 12 preview only");

async function receivePublishedUnit(owner: Page) {
  const { model, code } = await receiveNewPart(owner, { serial: uniqueName("P12") });
  const link = owner.getByRole("status").getByRole("link", { name: new RegExp(model) });
  const href = await link.getAttribute("href");
  const id = href?.match(/\/admin\/inventory\/([\da-f-]{36})$/i)?.[1];
  if (!href || !id) throw new Error("Missing stock link for the isolated preview receipt.");

  const apiPath = `/api/v1/admin/retail/stock-items/${id}`;
  const { requestToken } = await getJson<{ requestToken: string }>(owner.request, "/api/v1/identity/antiforgery");
  for (const file of ["gpu-v2.png", "cpu-v2.png", "ram-v2.png"]) {
    const response = await owner.request.post(`${apiPath}/photos`, {
      headers: { "X-CSRF-TOKEN": requestToken },
      multipart: { image: createReadStream(new URL(`../public/images/categories/${file}`, import.meta.url)) }
    });
    expect(response.ok(), `Upload fixture image ${file}`).toBe(true);
  }
  const item = await getJson<Schemas["StoreItemDetail"]>(owner.request, `/api/v1/store/items/${code}`);
  expect(item.available).toBe(1);
  return { item, apiPath, href };
}

async function reachCheckoutConfirmation(customer: Page, slug: string) {
  await customer.goto(`/ar/p/${slug}`);
  const panel = customer.locator(".mas-product-detail");
  await expect(panel).toHaveAttribute("data-mas-stock", "in");
  await expect(panel).toHaveAttribute("data-mas-price", "1500");
  await panel.getByRole("button", { name: ar.cart.add, exact: true }).click();
  await expect(customer.getByRole("button", { name: ar.site.toast.viewCart })).toBeVisible();
  await customer.goto("/ar/checkout");
  await customer.getByRole("textbox", { name: ar.checkout.customer.name, exact: true }).fill(uniqueName("عميل اختبار"));
  await customer.getByRole("textbox", { name: ar.checkout.customer.phone, exact: true }).fill(uniquePhone());
  await customer.getByRole("button", { name: ar.checkout.wizard.continueDelivery }).click();
  await customer.locator('input[name="fulfillment"][value="Pickup"]').check({ force: true });
  await customer.getByRole("button", { name: ar.checkout.wizard.continuePayment }).click();
}

test("an open checkout follows a real price update and loses confirmation when POS sells the last unit", async ({ page: owner, browser }) => {
  test.setTimeout(180_000);
  const inbox = await newApi();
  const customerContext = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 360, height: 800 } });
  try {
    await signIn(owner, inbox, OWNER_EMAIL);
    await expect(owner).toHaveURL(url => /^\/ar\/admin(?:\/|$)/.test(url.pathname));
    const { item, apiPath, href } = await receivePublishedUnit(owner);
    const customer = await customerContext.newPage();
    await signIn(customer, inbox, uniqueEmail("p12"), "/products");
    await expect(customer).toHaveURL(url => url.pathname === "/ar/products");
    await reachCheckoutConfirmation(customer, item.slug);
    const confirm = customer.getByRole("button", { name: ar.checkout.summary.confirm, exact: true });
    const line = customer.getByRole("main").getByRole("listitem").filter({ hasText: item.modelName });
    await expect(confirm).toBeEnabled();
    await expect(line.getByText("1,500", { exact: true })).toBeVisible();

    await owner.goto(href);
    await owner.getByLabel(ar.admin.inventory.form.price, { exact: true }).fill("1750");
    const saved = owner.waitForResponse(response => new URL(response.url()).pathname === apiPath && response.request().method() === "PUT");
    await owner.getByRole("button", { name: ar.admin.inventory.form.save, exact: true }).click();
    expect((await saved).ok()).toBe(true);
    await expect(line.getByText("1,750", { exact: true })).toBeVisible({ timeout: 12_000 });
    await expect(line.getByText("1,500", { exact: true })).toHaveCount(0);
    await expect(confirm).toBeEnabled();

    await sellAtCounter(owner, item.code);
    await expect(customer.getByText(ar.checkout.removedNotice, { exact: true })).toBeVisible({ timeout: 12_000 });
    await expect(customer.getByRole("heading", { name: ar.checkout.empty, exact: true })).toBeVisible();
    await expect(confirm).toHaveCount(0);
    await expect(customer).toHaveURL(/\/ar\/checkout$/);
  } finally {
    await customerContext.close();
    await inbox.dispose();
  }
});
