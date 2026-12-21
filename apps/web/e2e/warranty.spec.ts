import { expect, test } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { BASE_URL, SIGNED_OUT } from "./support/env";
import { getJson } from "./support/api";
import { requestStepUpHeaders } from "./support/step-up";
import { ar } from "./support/copy";
import { sellAtCounter } from "./support/pos";
import { receiveNewPart } from "./support/purchase";

// The demo parts carry no warranty label, so the flow makes its own: a part bought with a warranty, sold and handed over (which starts it).
test("a sold part with a warranty is found by its MA code", async ({ page }) => {
  const serial = "SN-" + crypto.randomUUID() + "-12345678901234567890";
  const { code } = await receiveNewPart(page, { warranty: "سنة", serial });
  await sellAtCounter(page, code);
  await expect(page.getByText(ar.admin.serialReview.saved, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: ar.admin.pos.sold.deliver }).click();
  await expect(page.getByText(ar.admin.pos.sold.delivered)).toBeVisible();

  const invoice = page.getByRole("link", { name: ar.admin.orders.actions.invoice.open, exact: true });
  await expect(invoice).toBeVisible();
  const href = await invoice.getAttribute("href");
  if (!href) throw new Error("Missing invoice");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(href);
  await expect(page.getByText(serial, { exact: true }).first()).toBeVisible();
  await page.reload();
  const paper = page.getByRole("combobox", { name: ar.invoice.paper });
  const sheet = page.locator("[data-print-invoice]");
  for (const size of ["a4", "80", "58"]) {
    await page.emulateMedia({ media: "screen" });
    await paper.selectOption(size);
    await page.emulateMedia({ media: "print" });
    await expect(sheet.getByText(serial, { exact: true })).toBeVisible();
    if (size !== "a4") {
      expect(await sheet.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    }
  }
  await page.emulateMedia({ media: "screen" });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto(`/ar/admin/warranties?q=${encodeURIComponent(code)}`);
  await expect(page.getByText(code, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("سنة", { exact: false }).filter({ visible: true }).first()).toBeVisible();
});

test("numeric serial keeps leading zeros on the public lookup and the invoice follows the warranty switch", async ({ page, browser }) => {
  test.setTimeout(260_000);
  test.skip(process.env.E2E_ISOLATED_STAFF !== "1" || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
    "Only change warranty settings on a disposable local preview");
  const settings = "/api/v1/admin/storefront/settings";
  async function switchWarranty(enabled: boolean) {
    const current = await getJson<Schemas["StoreSettingsAdminView"]>(page.request, settings);
    if (current.controls.warrantyEnabled === enabled) return;
    const headers = await requestStepUpHeaders(page.request);
    const { requestToken } = await getJson<{ requestToken: string }>(page.request, "/api/v1/identity/antiforgery");
    const saved = await page.request.put(settings + "/controls", {
      data: { value: { ...current.controls, warrantyEnabled: enabled }, rowVersion: current.rowVersion },
      headers: { ...headers, "X-CSRF-TOKEN": requestToken }
    });
    expect(saved.status()).toBe(200);
  }
  const initial = await getJson<Schemas["StoreSettingsAdminView"]>(page.request, settings);
  const serial = "000" + Date.now();
  const guest = await browser.newPage({ storageState: SIGNED_OUT, viewport: { width: 360, height: 800 } });
  try {
    await switchWarranty(true);
    const { model, code } = await receiveNewPart(page, { warranty: "سنة", serial });
    await sellAtCounter(page, code);
    await page.getByRole("button", { name: ar.admin.pos.sold.deliver }).click();
    const link = page.getByRole("link", { name: ar.admin.orders.actions.invoice.open, exact: true });
    await expect(link).toBeVisible();
    const invoice = new URL((await link.getAttribute("href"))!, page.url()).href;
    await guest.goto(invoice);
    await expect(guest.locator("[data-unit-serial]").filter({ hasText: serial }).first()).toBeVisible();
    if (initial.invoice.showWarrantyQr) await expect(guest.locator("[data-invoice-qr] svg")).toBeVisible();
    await guest.goto("/ar/warranty");
    await guest.locator("#warranty-q").fill(serial);
    await guest.locator("#warranty-q").press("Enter");
    await expect(guest.getByRole("heading", { name: model, exact: true })).toBeVisible();
    expect(new URL(guest.url()).searchParams.get("q")).toBe("SN:" + serial);
    await guest.reload();
    await expect(guest.locator("#warranty-q")).toHaveValue(serial);
    await switchWarranty(false);
    await guest.goto(invoice);
    await expect(guest.locator("[data-unit-serial]").filter({ hasText: serial }).first()).toBeVisible();
    await expect(guest.locator("[data-invoice-qr], [data-warranty]")).toHaveCount(0);
  } finally {
    await guest.close();
    await switchWarranty(initial.controls.warrantyEnabled ?? false);
  }
});
