import { createReadStream } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { getJson } from "./support/api";
import { receiveNewPart } from "./support/purchase";
import { BASE_URL, SIGNED_OUT } from "./support/env";
import { ar } from "./support/copy";
import { sellAtCounter } from "./support/pos";

interface TestPart {
  code: string;
  slug: string;
  modelName: string;
  available: number;
}

/** Demo receipts have no photos. Only attach fixture images to a new test receipt in an isolated local preview. */
async function singleUnit(page: Page, keepAnother = false): Promise<TestPart> {
  const api = page.request;
  const { items } = await getJson<{ items: TestPart[] }>(api, "/api/v1/store/items?pageSize=48&condition=Used&inStock=true");
  const singles = items.filter(item => item.available === 1);
  const local = ["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname) && !!process.env.E2E_PREVIEW_KEY;
  if (singles.length > (keepAnother ? 1 : 0)) return singles.at(-1)!;
  if (!local) throw new Error("The demo store needs published single units for the sale and the remaining catalog.");

  async function receivePublishedUnit() {
    const { model, code } = await receiveNewPart(page);
    const href = await page.getByRole("status").getByRole("link", { name: new RegExp(model) }).getAttribute("href");
    const id = href?.match(/\/admin\/inventory\/([\da-f-]{36})$/i)?.[1];
    if (!id) throw new Error("Missing stock link for the new preview receipt.");
    const { requestToken } = await getJson<{ requestToken: string }>(api, "/api/v1/identity/antiforgery");
    for (const file of ["gpu-v2.png", "cpu-v2.png", "ram-v2.png"]) {
      const response = await api.post(`/api/v1/admin/retail/stock-items/${id}/photos`, {
        headers: { "X-CSRF-TOKEN": requestToken },
        multipart: { image: createReadStream(new URL("../public/images/categories/" + file, import.meta.url)) }
      });
      expect(response.ok()).toBe(true);
    }
    const part = await getJson<TestPart>(api, "/api/v1/store/items/" + code);
    expect(part.available).toBe(1);
    return part;
  }
  if (keepAnother && singles.length === 0) await receivePublishedUnit();
  return receivePublishedUnit();
}

test("a sold part stays in the catalog, after the available ones, and the old sold page is gone", async ({ page, browser }) => {
  const part = await singleUnit(page, true);
  const customer = await browser.newContext({ storageState: SIGNED_OUT, viewport: { width: 360, height: 800 } });
  const visitor = await customer.newPage();
  try {
    await visitor.goto(`/ar/p/${part.slug}`);
    const panel = visitor.locator("[data-mas-stock]").first();
    await expect(panel).toHaveAttribute("data-mas-stock", "in");
    await visitor.getByRole("button", { name: ar.cart.add, exact: true }).first().click();
    await expect(visitor.getByRole("button", { name: ar.site.toast.viewCart })).toBeVisible();
    const checkout = await customer.newPage();
    await checkout.goto("/ar/checkout");
    await expect(checkout.getByText(ar.checkout.loginRequired, { exact: true })
      .or(checkout.getByRole("button", { name: ar.checkout.wizard.continueDelivery }))).toBeVisible();
    await sellAtCounter(page, part.code);
    await expect(panel).toHaveAttribute("data-mas-stock", "out", { timeout: 8_000 });
    await expect(checkout.getByText(ar.checkout.removedNotice, { exact: true })).toBeVisible({ timeout: 8_000 });
    await expect(checkout.getByRole("heading", { name: ar.checkout.empty, exact: true })).toBeVisible();
    await expect(checkout.getByRole("button", { name: ar.checkout.summary.confirm })).toHaveCount(0);
    await checkout.close();
  } finally {
    await customer.close();
  }

  await page.goto(`/ar/products?search=${encodeURIComponent(part.code)}`);
  const card = page.getByRole("article").filter({ hasText: part.modelName });
  await expect(card.getByText("نفد", { exact: true })).toBeVisible();

  await page.goto("/ar/products");
  const cards = page.getByRole("article");
  await expect(cards.first().getByRole("button", { name: ar.cart.add })).toBeVisible();
  await page.getByRole("checkbox", { name: ar.catalog.filters.inStock }).click();
  await expect(page).toHaveURL(/stock=in/);
  await expect(cards.filter({ hasText: "نفد" })).toHaveCount(0);

  const sold = await page.goto("/ar/sold");
  expect(sold?.status()).toBe(404);
});

test("product catches up when the first live connection ends before sending a revision", async ({ page, browser }) => {
  const part = await singleUnit(page);
  const visitor = await browser.newPage({ storageState: SIGNED_OUT, viewport: { width: 360, height: 800 } });
  // Keep only the initial stream pending. The first real revision will already include the sale.
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    await visitor.route("**/api/v1/store/changes", async route => {
      await hold;
      await route.fulfill({ status: 204 });
    }, { times: 1 });
    const started = visitor.waitForRequest("**/api/v1/store/changes");
    await visitor.goto(`/ar/p/${part.slug}`, { waitUntil: "domcontentloaded" });
    await started;
    const panel = visitor.locator(".mas-product-detail[data-mas-stock]");
    await expect(panel).toHaveAttribute("data-mas-stock", "in");
    await sellAtCounter(page, part.code);
    release();
    await expect(panel).toHaveAttribute("data-mas-stock", "out", { timeout: 8_000 });
    await expect(panel.getByRole("button", { name: ar.cart.add, exact: true })).toHaveCount(0);
  } finally {
    release();
    await visitor.close();
  }
});

test("checkout reconciles a last unit sold while the customer is offline", async ({ page, browser }) => {
  const part = await singleUnit(page);
  const customer = await browser.newContext({ storageState: SIGNED_OUT, viewport: { width: 360, height: 800 } });
  const visitor = await customer.newPage();
  try {
    await visitor.goto(`/ar/p/${part.slug}`);
    await visitor.locator(".mas-product-detail").getByRole("button", { name: ar.cart.add, exact: true }).click();
    await expect(visitor.getByRole("button", { name: ar.site.toast.viewCart })).toBeVisible();
    await visitor.goto("/ar/checkout");
    await expect(visitor.getByText(ar.checkout.loginRequired, { exact: true })
      .or(visitor.getByRole("button", { name: ar.checkout.wizard.continueDelivery }))).toBeVisible();
    await customer.setOffline(true);
    await expect.poll(() => visitor.evaluate(() => navigator.onLine)).toBe(false);
    await sellAtCounter(page, part.code);
    await customer.setOffline(false);
    await expect(visitor.getByText(ar.checkout.removedNotice, { exact: true })).toBeVisible({ timeout: 8_000 });
    await expect(visitor.getByRole("heading", { name: ar.checkout.empty, exact: true })).toBeVisible();
    await expect(visitor.getByRole("button", { name: ar.checkout.summary.confirm })).toHaveCount(0);
  } finally {
    await customer.close();
  }
});
