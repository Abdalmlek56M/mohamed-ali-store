import { expect, test } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { ar } from "./support/copy";
import { availablePart } from "./support/catalog";
import { getJson, postJson } from "./support/api";
import { BASE_URL } from "./support/env";
import { uniquePhone } from "./support/names";

test.skip(process.env.P06_ISOLATED !== "1" || !process.env.E2E_PREVIEW_KEY ||
  !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Disposable local preview only");

for (const method of ["Pickup", "Delivery"]) {
  test("order-only contact correction for " + method, async ({ page }) => {
    const api = page.request;
    const part = await availablePart(api);
    const delivery = method === "Delivery";
    const me = () => getJson<{ email: string; phoneNumber?: string }>(api, "/api/v1/identity/me");
    const account = await me();
    const placed = await postJson<{ id: string; reference: string }>(api, "/api/v1/orders", {
      customer: { name: "QA contact", phone: uniquePhone(), phoneHasWhatsApp: true, email: null },
      fulfillmentMethod: method, paymentMethod: "CashOnDelivery",
      address: delivery ? { governorate: "C", area: "Area", street: "Main", building: "11" } : null,
      items: [{ code: part.code, stockItemId: null, assemblyId: null, salePrice: null, parts: null, quantity: 1, priceOption: "Alone" }],
      notes: null, usage: null, usageNote: null, leadSource: null, termsAccepted: true
    });
    const url = "/api/v1/admin/retail/orders/" + placed.id;
    const initial = (await getJson<Schemas["AdminOrderDetailView"]>(api, url)).order;
    const t = ar.admin.orders;
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/ar/admin/orders?id=" + placed.id);
    await page.getByRole("tab", { name: t.detail.tabs.customer }).click();
    await page.getByRole("button", { name: t.contactEdit.title }).click();
    const modal = page.getByRole("dialog", { name: t.contactEdit.title });
    const phone = uniquePhone();
    const save = modal.getByRole("button", { name: t.contactEdit.save });
    await modal.locator('[name="phone"]').fill("123");
    await expect(save).toBeDisabled();
    await modal.locator('[name="phone"]').fill(phone);
    await modal.locator('[name="email"]').fill("");
    if (delivery) {
      await expect(modal.locator('[name="governorate"]')).toHaveAttribute("readonly", "");
      await modal.locator('[name="street"]').fill("Second street");
    } else {
      await expect(modal.locator('[name="governorate"],[name="street"]')).toHaveCount(0);
    }
    expect(await modal.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const saved = page.waitForResponse(r => r.url().endsWith("/customer-contact") && r.request().method() === "PUT");
    await save.click();
    const res = await saved;
    expect(res.ok()).toBe(true);
    const payload = res.request().postDataJSON();
    if (delivery) expect(payload.address).not.toHaveProperty("governorate");
    else expect(payload.address).toBeNull();
    await expect(modal).not.toBeVisible();
    const updated = (await getJson<Schemas["AdminOrderDetailView"]>(api, url)).order;
    expect(updated.phoneNumber).toBe(phone);
    expect(updated.customerEmail).toBeNull();
    expect(updated.deliveryFee).toBe(initial.deliveryFee);
    expect(updated.total).toBe(initial.total);
    expect(updated.reservedUntilUtc).toBe(initial.reservedUntilUtc);
    expect(updated.address?.governorate).toBe(initial.address?.governorate);
    if (delivery) expect(updated.address?.street).toBe("Second street");
    const event = updated.events.find(e => e.eventType === "Contact:Updated");
    expect(event).toBeTruthy();
    expect(JSON.stringify(event)).not.toContain(phone);
    const after = await me();
    expect(after.email).toBe(account.email);
    expect(after.phoneNumber).toBe(account.phoneNumber);
  });
}
