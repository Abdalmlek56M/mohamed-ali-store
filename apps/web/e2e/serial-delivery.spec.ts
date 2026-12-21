import { expect, test, type Page } from "@playwright/test";
import { BASE_URL } from "./support/env";
import { choosePolicy, readPolicy } from "./support/serial-policy";
import { ar } from "./support/copy";
import { receiveNewPart } from "./support/purchase";
import { sellAtCounter } from "./support/pos";

const serials = ar.admin.serialReview;
const pos = ar.admin.pos;

test("inventory can record a missing serial before handover and the guest invoice retains it", async ({ page, browser }) => {
  const { code } = await receiveNewPart(page);
  const serial = "STORE-" + Date.now();
  await sellAtCounter(page, code);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator('input[name^="serial-"]').fill(serial);
  const deliver = page.getByRole("button", { name: pos.sold.deliver, exact: true });
  await expect(deliver).toBeDisabled();
  await page.getByRole("button", { name: serials.save, exact: true }).click();
  await expect(page.getByText(serials.saved, { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: serials.title })).toBeInViewport({ ratio: 0.1 });
  const delivered = page.waitForResponse(r => r.url().endsWith("/status") && r.request().postDataJSON().status === "Delivered" && r.ok());
  await deliver.click();
  const order = await (await delivered).json();
  const detail = await (await page.request.get("/api/v1/admin/retail/orders/" + order.id)).json();
  expect(detail.units[0]).toMatchObject({ serialState: "Present", serialNumber: serial, serialEditable: false, missingSerialReason: null });
  const href = await page.getByRole("link", { name: ar.admin.orders.actions.invoice.open, exact: true }).getAttribute("href");
  if (!href) throw new Error("Missing invoice link");
  const guest = await browser.newPage({ storageState: { cookies: [], origins: [] }, viewport: { width: 360, height: 800 } });
  try {
    await guest.goto(new URL(href, page.url()).href);
    for (const media of ["screen", "print"] as const) {
      await guest.emulateMedia({ media });
      await expect(guest.locator("[data-unit-serial]:visible").filter({ hasText: serial }).first()).toBeVisible();
    }
  } finally { await guest.close(); }
});


const isolated = process.env.E2E_ISOLATED_STAFF === "1" && ["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname);
const statusResponse = (page: Page, status: string) => page.waitForResponse(r =>
  r.url().endsWith("/status") && r.request().method() === "POST" && r.request().postDataJSON().status === status);

test("real policy change preserves the first reason, flags only the other unit and resumes a prepared sale", async ({ page, browser }) => {
  test.setTimeout(230_000);
  test.skip(!isolated, "Changes store settings in the disposable local preview only");
  const original = await readPolicy(page);
  const owner = await browser.newPage({ viewport: { width: 360, height: 800 }, storageState: await page.context().storageState() });
  try {
    await choosePolicy(owner, false);
    const { code } = await receiveNewPart(page, { quantity: 2, paid: 2000 });
    const sale = page.waitForResponse(r => r.url().endsWith("/pos/sales") && r.ok(), { timeout: 45000 });
    await sellAtCounter(page, code, "Cash", { quantity: 2, beforeConfirm: async () => {
      await expect(page.getByText(pos.summary.serialWarning)).toBeVisible();
    } });
    const order = await (await sale).json();
    const endpoint = "/api/v1/admin/retail/orders/" + order.id;
    const detail = await (await page.request.get(endpoint)).json();
    expect(detail.units).toHaveLength(2);
    expect(detail.serialSummary.requireSerialOrReasonOnDelivery).toBe(false);
    const first = detail.units[0].unitId;
    const other = detail.units[1].unitId;
    const reason = "No serial printed on the first part";
    const deliver = page.getByRole("button", { name: pos.sold.deliver, exact: true });
    await expect(deliver).toBeEnabled();
    await page.getByLabel(serials.absent).first().check();
    await expect(deliver).toBeDisabled();
    const field = page.locator('input[name="reason-' + first + '"]');
    await field.fill(reason);
    await expect(deliver).toBeEnabled();
    await choosePolicy(owner, true);
    const failed = statusResponse(page, "Delivered");
    await deliver.click();
    const response = await failed;
    expect(response.status()).toBe(409);
    expect(await response.json()).toMatchObject({ code: "SERIAL_REASON_REQUIRED", missingUnitIds: [other] });
    const retry = page.getByRole("button", { name: pos.sold.resumeDelivery, exact: true });
    await expect(retry).toBeDisabled();
    await expect(field).toHaveValue(reason);
    await expect(page.getByText(serials.needed, { exact: true })).toHaveCount(1);
    await expect(page.locator("fieldset").filter({ has: page.locator('input[name="serial-' + other + '"]') })
      .getByText(serials.needed, { exact: true })).toBeVisible();
    expect((await (await page.request.get(endpoint)).json()).order.status).toBe("Preparing");
    await page.getByLabel(serials.absent).nth(1).check();
    await page.locator('input[name="reason-' + other + '"]').fill("No manufacturer label");
    await expect(page.getByText(serials.needed, { exact: true })).toHaveCount(0);
    const done = statusResponse(page, "Delivered");
    await retry.click();
    expect((await done).ok()).toBe(true);
    const result = await (await page.request.get(endpoint)).json();
    expect(result.order.status).toBe("Delivered");
    expect(result.serialSummary.documentedMissingCount).toBe(2);
    expect(result.units[0].missingSerialReason).toBe(reason);
    expect(result.units[1].missingSerialReason).toBe("No manufacturer label");
  } finally {
    try { await choosePolicy(owner, original); } finally { await owner.close(); }
  }
});

test("warn-only handover allows an unnumbered unit without entering a reason", async ({ page }) => {
  test.setTimeout(230_000);
  test.skip(!isolated, "Changes store settings in the disposable local preview only");
  const original = await readPolicy(page);
  try {
    await choosePolicy(page, false);
    const { code } = await receiveNewPart(page);
    await sellAtCounter(page, code);
    await expect(page.getByLabel(serials.absent)).not.toBeChecked();
    const done = statusResponse(page, "Delivered");
    await page.getByRole("button", { name: pos.sold.deliver, exact: true }).click();
    const response = await done;
    expect(response.ok()).toBe(true);
    expect(response.request().postDataJSON().missingSerialReasons).toBeUndefined();
    expect((await response.json()).status).toBe("Delivered");
  } finally {
    if (original) await choosePolicy(page, original);
  }
});

test("shipped order keeps the staff note separate from the unit reason on delivery", async ({ page }) => {
  const { code } = await receiveNewPart(page);
  const sale = page.waitForResponse(r => r.url().endsWith("/pos/sales") && r.ok(), { timeout: 45000 });
  await sellAtCounter(page, code, "Cash", { delivery: true });
  const order = await (await sale).json();
  expect(order.fulfillmentMethod).toBe("Delivery");
  await expect(page.getByRole("button", { name: pos.sold.deliver, exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: pos.sold.openOrder, exact: true }).click();
  const labels = ar.admin.orders.actions.next;
  for (const step of ["Preparing", "Shipped"] as const) {
    const response = statusResponse(page, step);
    await page.getByRole("button", { name: labels[step], exact: true }).click();
    expect((await response).ok()).toBe(true);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  const panel = page.getByRole("region", { name: serials.title });
  await panel.getByLabel(serials.absent).check();
  const deliver = page.getByRole("button", { name: labels.Delivered, exact: true });
  await expect(deliver).toBeDisabled();
  await panel.locator('input[name^="reason-"]').fill("Unmarked unit");
  const notes = page.locator("form").filter({ has: deliver }).locator('input[name="notes"]');
  await notes.fill("Courier confirmed receipt");
  const response = statusResponse(page, "Delivered");
  await deliver.click();
  expect((await response).ok()).toBe(true);
  const result = await (await page.request.get("/api/v1/admin/retail/orders/" + order.id)).json();
  expect(result.order.status).toBe("Delivered");
  expect(result.order.events.at(-1).notes).toBe("Courier confirmed receipt");
  expect(result.units[0].missingSerialReason).toBe("Unmarked unit");
});
