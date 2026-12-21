import { createReadStream } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { getJson } from "./support/api";
import { availablePart, placePickupOrder } from "./support/catalog";
import { formatEgp } from "../src/lib/format";
import { ar } from "./support/copy";
import { BASE_URL, OWNER_EMAIL, SIGNED_OUT } from "./support/env";
import { uniquePhone } from "./support/names";
import { receiveNewPart } from "./support/purchase";
import { signIn } from "./support/sign-in";
import { approve } from "./support/step-up";

test.skip(process.env.P06_ISOLATED !== "1" || !process.env.E2E_PREVIEW_KEY ||
  !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Disposable Phase 06 preview only");

// Lose only the first response, after the real API has committed the request.
async function loseResponse(page: Page, path: string) {
  const requests: { idempotencyKey?: string }[] = [];
  const results: { id: string; reference: string }[] = [];
  await page.route("**" + path, async route => {
    if (route.request().method() !== "POST") return route.continue();
    requests.push(route.request().postDataJSON());
    const response = await route.fetch({ maxRetries: 0 });
    expect(response.status()).toBe(200);
    results.push(await response.json());
    return requests.length === 1 ? route.abort("failed") : route.fulfill({ response });
  });
  return { requests, results };
}

test("guest checkout and payment recover the same committed writes after losing both replies", async ({ page, browser }) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(20000);
  if ((await page.request.get("/api/v1/identity/me")).status() !== 200) {
    await signIn(page, page.request, OWNER_EMAIL);
    await expect(page).toHaveURL(url => /^\/(ar\/)?admin(\/|$)/.test(url.pathname));
  }
  const { code, model } = await receiveNewPart(page, { quantity: 2 });
  const link = page.getByRole("status").getByRole("link", { name: new RegExp(model) });
  const stockId = (await link.getAttribute("href"))?.match(/\/inventory\/([\da-f-]{36})$/i)?.[1];
  expect(stockId).toBeTruthy();
  const { requestToken } = await getJson<{ requestToken: string }>(page.request, "/api/v1/identity/antiforgery");
  for (const file of ["gpu-v2.png", "cpu-v2.png", "ram-v2.png"]) {
    const result = await page.request.post("/api/v1/admin/retail/stock-items/" + stockId + "/photos", {
      headers: { "X-CSRF-TOKEN": requestToken },
      multipart: { image: createReadStream(new URL("../public/images/categories/" + file, import.meta.url)) }
    });
    expect(result.ok()).toBe(true);
  }
  const part = await getJson<{ slug: string }>(page.request, "/api/v1/store/items/" + code);
  const guest = await browser.newPage({ baseURL: BASE_URL, storageState: SIGNED_OUT, viewport: { width: 360, height: 800 } });
  try {
    const checkout = await loseResponse(guest, "/api/v1/orders");
    await guest.goto("/ar/p/" + part.slug);
    await guest.getByRole("button", { name: ar.cart.add, exact: true }).first().click();
    await expect(guest.getByRole("button", { name: ar.site.toast.viewCart })).toBeVisible();
    await guest.goto("/ar/checkout");
    const t = ar.checkout;
    await guest.getByRole("textbox", { name: t.customer.name, exact: true }).fill("عميل اختبار");
    await guest.getByRole("textbox", { name: t.customer.phone, exact: true }).fill(uniquePhone());
    await guest.getByRole("button", { name: t.wizard.continueDelivery }).click();
    await guest.locator('label:has(input[value="Pickup"])').click();
    await guest.getByRole("button", { name: t.wizard.continuePayment }).click();
    await guest.locator('label:has(input[value="CashOnDelivery"])').click();
    await guest.locator('input[name="termsAccepted"]').check();
    const place = guest.getByRole("button", { name: t.summary.confirm });
    await place.click();
    await expect(guest.getByText(t.problems.unconfirmed)).toBeVisible();
    await place.click();
    await expect(guest).toHaveURL(/checkout\/success/);
    expect(checkout.requests).toHaveLength(2);
    expect(checkout.requests[0]?.idempotencyKey).toBeTruthy();
    expect(checkout.requests[1]).toEqual(checkout.requests[0]);
    const order = checkout.results[0]!;
    expect(checkout.results[1]?.id).toBe(order.id);

    const url = "/api/v1/admin/retail/orders/" + order.id;
    const payment = await loseResponse(page, url + "/payments");
    await page.goto("/ar/admin/orders?id=" + order.id);
    const record = ar.admin.orders.payment.record;
    await page.getByRole("button", { name: record.button, exact: true }).click();
    const dialog = page.getByRole("dialog").last();
    await dialog.getByRole("button", { name: record.review, exact: true }).click();
    const confirm = dialog.getByRole("button", { name: record.confirm, exact: true });
    await confirm.click();
    await expect(dialog.getByText(record.unconfirmed)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(new RegExp("orders\\?id=" + order.id));
    await expect(page.getByRole("button", { name: record.button, exact: true })).toBeVisible();
    await page.getByRole("button", { name: record.button, exact: true }).click();
    await expect(dialog.getByText(record.unconfirmed)).toBeVisible();
    await confirm.click();
    await expect(page.getByText(record.done, { exact: true })).toBeVisible();
    expect(payment.requests).toHaveLength(2);
    expect(payment.requests[0]?.idempotencyKey).toBeTruthy();
    expect(payment.requests[0]?.idempotencyKey).not.toBe(checkout.requests[0]?.idempotencyKey);
    expect(payment.requests[1]).toEqual(payment.requests[0]);
    const saved = (await getJson<Schemas["AdminOrderDetailView"]>(page.request, url)).order;
    expect(saved.payments).toHaveLength(1);
    expect(saved.paidAmount).toBe(saved.total);
    expect(saved.paymentStatus).toBe("Paid");
  } finally {
    await guest.close();
  }
});

test("only the owner sees the full waiver and confirms it by code without completing the order", async ({ page }) => {
  test.setTimeout(165000);
  const api = page.request;
  const { reference } = await placePickupOrder(api, await availablePart(api));
  const url = "/ar/admin/orders?q=" + reference;
  const payment = ar.admin.orders.payment;
  const open = async () => {
    await page.goto(url);
    await page.getByRole("button", { name: reference, exact: true }).click();
    await expect(page.getByRole("button", { name: payment.record.button })).toBeVisible();
  };
  await page.setViewportSize({ width: 360, height: 800 });
  // Keep permissions, change only the role returned to the UI. No protected write in this view.
  await page.route("**/api/v1/identity/me", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), roles: ["Finance"] } });
  });
  await open();
  await expect(page.getByText(payment.waiversTitle)).toHaveCount(0);
  await page.unroute("**/api/v1/identity/me");
  await open();
  await page.getByText(payment.waiversTitle).click();
  await page.getByRole("button", { name: payment.waive.button, exact: true }).click();
  const modal = page.getByRole("dialog", { name: payment.waive.title });
  const confirm = modal.getByRole("button", { name: payment.waive.confirm, exact: true });
  await modal.locator("textarea").fill("1234");
  await expect(confirm).toBeDisabled();
  await modal.locator("textarea").fill("إعفاء باعتماد المالك");
  const result = page.waitForResponse(r => r.url().endsWith("/payment/waive") && r.ok(), { timeout: 135000 });
  await confirm.click();
  await approve(page);
  const order: Schemas["OrderView"] = await (await result).json();
  expect(order.paymentStatus).toBe("Waived");
  expect(order.paidAmount).toBe(0);
  expect(order.status).toBe("New");
  await expect(page.getByText(payment.waiversTitle)).toHaveCount(0);
});

test("admin and pickup show the same recorded part-payment and remaining balance on mobile", async ({ page }) => {
  const api = page.request;
  if ((await api.get("/api/v1/identity/me")).status() !== 200) {
    await signIn(page, api, OWNER_EMAIL);
    await expect(page).toHaveURL(url => /^\/(ar\/)?admin(\/|$)/.test(url.pathname));
  }
  const order = await placePickupOrder(api, await availablePart(api, 1));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/orders?q=" + order.reference);
  await page.getByRole("button", { name: order.reference, exact: true }).click();
  const record = ar.admin.orders.payment.record;
  await page.getByRole("button", { name: record.button, exact: true }).click();
  const modal = page.getByRole("dialog").last();
  const amount = modal.getByLabel(record.amount, { exact: true });
  const total = Number(await amount.inputValue());
  const part = Math.floor(total / 2);
  expect(part).toBeGreaterThan(0);
  await amount.fill(String(part));
  await modal.getByRole("button", { name: record.review, exact: true }).click();
  await modal.getByRole("button", { name: record.confirm, exact: true }).click();
  await expect(page.getByText(record.done, { exact: true })).toBeVisible();
  await expect(page.getByText(ar.admin.orders.payment.waiversTitle)).toHaveCount(0);
  const checkBalance = async () => {
    const money = ar.admin.orders.detail.money;
    const summary = modal.locator("dl").filter({ hasText: money.remaining }).first();
    for (const [label, value] of [[money.total, total], [money.paid, part], [money.remaining, total - part]] as const) {
      await expect(summary.locator("div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd")).toHaveText(formatEgp(value, "ar"));
    }
    expect(await modal.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  };
  await checkBalance();
  await page.goto("/ar/cashier");
  await page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.pickup) }).click();
  await page.getByRole("listitem").filter({ hasText: order.reference })
    .getByRole("button", { name: ar.cashier.pickup.previewAndHandOver }).click();
  await checkBalance();
});

test("refund a pickup once after losing the response, then cancel separately", async ({ page }) => {
  test.setTimeout(245000);
  const api = page.request;
  const { reference } = await placePickupOrder(api, await availablePart(api));
  const orders = ar.admin.orders;
  const refund = orders.refund;
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/orders?q=" + reference);
  await button(reference).click();
  const record = orders.payment.record;
  await button(record.button).click();
  const modal = page.getByRole("dialog").last();
  await modal.getByLabel(record.amount, { exact: true }).fill("20.25");
  await button(record.review).click();
  const payment = page.waitForResponse(r => r.url().endsWith("/payments") && r.request().method() === "POST");
  await button(record.confirm).click();
  const paid: Schemas["OrderView"] = await (await payment).json();
  const url = "/api/v1/admin/retail/orders/" + paid.id;
  const accounts = () => getJson<Schemas["MoneyAccountView"][]>(api, "/api/v1/admin/retail/money/accounts");
  const before = (await accounts()).find(a => a.isActive && a.kind === "Cash" && a.balance >= 20.25)!;
  expect(before).toBeDefined();
  const cancel = page.getByRole("menuitem", { name: orders.actions.cancel.button });
  await expect(page.getByText(refund.before)).toBeVisible();
  await expect(page.getByText(orders.payment.waiversTitle)).toHaveCount(0);
  await button(orders.detail.moreActions).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(cancel).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button(refund.start).click();
  await expect(modal.getByText(formatEgp(20.25, "ar"), { exact: true })).toBeVisible();
  await button(refund.account).click();
  await page.getByRole("option").filter({ hasText: before.name }).first().click();
  const reason = modal.locator("textarea");
  await reason.fill("abc");
  await expect(button(refund.confirm)).toBeDisabled();
  await reason.fill("طلب العميل الإلغاء قبل التسليم");
  expect(await modal.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  // Simulate a delayed read replica as well as a lost reply. Normally the live order
  // refresh resolves this ambiguity before the second step-up code can be sent.
  const lastKnown = await getJson<Schemas["AdminOrderDetailView"]>(api, url);
  await page.route("**" + url, route => route.request().method() === "GET"
    ? route.fulfill({ json: lastKnown }) : route.continue());
  const attempts = await loseResponse(page, url + "/pre-delivery-refund");
  await button(refund.confirm).click();
  await approve(page);
  await expect(page.getByText(refund.unknown)).toBeVisible();
  await expect(reason).toBeDisabled();
  await modal.getByRole("button", { name: refund.retry }).click();
  await approve(page);
  await page.unroute("**" + url);
  await expect(page.getByText(refund.cancelOnly)).toBeVisible();
  expect(attempts.requests).toHaveLength(2);
  expect(attempts.requests[0]).toEqual(attempts.requests[1]);
  expect(attempts.requests[0]?.idempotencyKey).toBeTruthy();
  expect(attempts.requests[0]).not.toHaveProperty("amount");
  const detail = await getJson<Schemas["AdminOrderDetailView"]>(api, url);
  expect(detail.order.preDeliveryRefunds).toHaveLength(1);
  expect(detail.order.refundedAmount).toBe(20.25);
  expect(detail.order.status).toBe("New");
  expect((await accounts()).find(a => a.id === before.id)?.balance).toBeCloseTo(before.balance - 20.25, 2);
  await expect(button(record.button)).toHaveCount(0);
  await expect(button(refund.start)).toHaveCount(0);
  await expect(page.getByText("طلب العميل الإلغاء قبل التسليم")).toBeVisible();
  await expect(button(orders.actions.next.Confirmed)).toHaveCount(0);
  await button(orders.detail.moreActions).click();
  await cancel.click();
  await modal.getByRole("button", { name: orders.actions.cancel.confirm }).click();
  await expect(page.getByText(orders.detail.cancelled)).toBeVisible();
  expect((await getJson<Schemas["AdminOrderDetailView"]>(api, url)).order.status).toBe("Cancelled");
});
