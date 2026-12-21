import { expect, test } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { ar } from "./support/copy";
import { BASE_URL, SIGNED_OUT } from "./support/env";
import { getJson, postJson } from "./support/api";
import { uniquePhone } from "./support/names";

test("a guest correcting a phone number only keeps the latest coupon result", async ({ request, browser }) => {
  test.skip(!process.env.E2E_PREVIEW_KEY || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
    "Local preview only. Creates a test coupon.");
  const items = await getJson<Schemas["StoreItemPage"]>(request, "/api/v1/store/items?inStock=true&pageSize=48");
  const part = items.items.find(item => item.available && item.priceOptions.includes("Alone") && item.offerPrice == null);
  if (!part) throw new Error("Seed an available standalone item without an offer.");
  const code = "Q" + Date.now();
  await postJson(request, "/api/v1/admin/retail/coupons", {
    code, discountKind: "Amount", discountValue: 1, sourceName: "Local checkout test", oncePerCustomer: true
  });
  const guest = await browser.newPage({ baseURL: BASE_URL, storageState: SIGNED_OUT, viewport: { width: 360, height: 800 } });
  try {
    const first = uniquePhone();
    const corrected = uniquePhone();
    await guest.goto("/ar/p/" + part.slug);
    await guest.getByRole("button", { name: ar.cart.add, exact: true }).first().click();
    await expect(guest.getByRole("button", { name: ar.site.toast.viewCart })).toBeVisible();
    await guest.goto("/ar/checkout");
    const phone = guest.locator('input[name="phone"]');
    await phone.fill(first);
    await expect(guest.getByRole("textbox", { name: ar.checkout.customer.email, exact: true })).toHaveValue("");
    const firstResult = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const delayed = Promise.withResolvers<void>();
    // Keep the real evaluation, but deliver the old success after a simulated customer-specific refusal.
    await guest.route("**/api/v1/store/cart/evaluate", async route => {
      const payload = route.request().postDataJSON();
      if (payload.couponCode !== code) return route.continue();
      const response = await route.fetch();
      const data = await response.json();
      if (payload.phone === first) {
        firstResult.resolve();
        await release.promise;
        await route.fulfill({ response });
        delayed.resolve();
        return;
      }
      if (payload.phone === corrected) {
        data.coupon = { code, discount: 0, problem: "AlreadyUsed" };
        data.couponDiscount = 0;
        data.subtotal = data.itemsSubtotalBeforeCoupon;
      }
      await route.fulfill({ response, json: data });
    });
    await guest.locator('input[name="couponCode"]').fill(code);
    await guest.getByRole("button", { name: ar.checkout.coupon.apply, exact: true }).click();
    await firstResult.promise;
    await phone.fill(corrected);
    await expect(guest.getByText(ar.coupon.problems.AlreadyUsed)).toBeVisible();
    release.resolve();
    await delayed.promise;
    await expect(guest.getByText(ar.coupon.problems.AlreadyUsed)).toBeVisible();
    await phone.fill("010");
    await expect(guest.getByText(ar.checkout.coupon.finishPhone)).toBeVisible();
    await phone.fill(uniquePhone());
    await guest.getByRole("button", { name: ar.checkout.coupon.accept, exact: true }).click();
    await expect(guest.getByText(code, { exact: true })).toBeVisible();
    expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await guest.close();
  }
});

test("guest sees the corrected phone's net price and can explicitly continue without a rejected code", async ({ browser }) => {
  const page = await browser.newPage({ baseURL: BASE_URL, storageState: SIGNED_OUT, viewport: { width: 360, height: 800 } });
  const line = { code: "MA-0001", modelName: "CPU", kind: "Item", condition: "New", warrantyLabel: null,
    thumbnailStorageKey: null, quantity: 1, maxQuantity: 2, priceOption: "Alone", unitPrice: 500 };
  try {
    await page.addInitScript(row => localStorage.setItem("mas.cart.v1", JSON.stringify([row])), line);
    let compared = false;
    await page.route("**/api/v1/**", async route => {
      if (route.request().url().endsWith("/identity/antiforgery")) return route.fulfill({ json: { requestToken: "fixture" } });
      if (!route.request().url().endsWith("/store/cart/evaluate")) return route.fulfill({ status: 404, json: {} });
      const body = route.request().postDataJSON();
      const rejected = body.phone === "01022222222";
      if (rejected && body.previousPhone === "01011111111" && body.expectedSubtotal === 450 &&
        body.expectedCouponDiscount === 50 && body.expectedCouponCode === "SAVE") compared = true;
      const discount = body.couponCode && !rejected ? 50 : 0;
      return route.fulfill({ json: {
        lines: [{ ...line, reasons: [] }], removedLines: [], evaluatedPhone: body.phone,
        coupon: body.couponCode ? { code: "SAVE", discount, problem: rejected ? "AlreadyUsed" : null } : null,
        couponChanged: rejected, couponDiscount: discount, subtotal: 500 - discount, requiresCustomerConfirmation: rejected
      } });
    });
    await page.goto("/ar/checkout");
    const phone = page.locator('input[name="phone"]');
    await phone.fill("01011111111", { timeout: 8000 });
    await page.locator('input[name="couponCode"]').fill("SAVE");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button(ar.checkout.coupon.apply).click();
    await expect(page.getByText("SAVE", { exact: true })).toBeVisible();
    await phone.fill("01022222222");
    await expect(page.getByText(ar.coupon.problems.AlreadyUsed)).toBeVisible();
    expect(compared).toBe(true);
    await button(ar.checkout.coupon.without).click();
    await expect(page.locator('input[name="couponCode"]')).toBeVisible();
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(360);
  } finally {
    await page.close();
  }
});
