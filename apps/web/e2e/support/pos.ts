import { expect, type Page } from "@playwright/test";
import { ar } from "./copy";
import { uniqueName, uniquePhone } from "./names";

const pos = ar.admin.pos;

/** Sells the stock item with this code over the counter, paid in full, and waits for the confirmed-sale panel. */
export async function sellAtCounter(page: Page, code: string, method: "Cash" | "BankTransfer" = "Cash", options: { beforeConfirm?: () => Promise<void>; quantity?: number; delivery?: boolean } = {}): Promise<void> {
  await page.goto("/ar/admin/pos");
  await page.getByRole("searchbox", { name: pos.picker.search }).fill(code);
  await page.getByRole("listitem").filter({ hasText: code }).getByRole("button", { name: pos.picker.add }).click();
  await expect(page.getByRole("button", { name: pos.payments.fill })).toBeVisible();

  for (let n = 1; n < (options.quantity ?? 1); n++) await page.getByRole("button", { name: ar.ds.increase, exact: true }).click();
  await page.getByLabel(pos.customer.name, { exact: true }).fill(uniqueName("عميل كاشير"));
  await page.getByLabel(pos.customer.phone, { exact: true }).fill(uniquePhone());

  if (options.delivery) {
    await page.getByRole("radiogroup", { name: pos.fulfillment.title })
      .getByText(ar.admin.orders.fulfillmentKinds.Delivery, { exact: true }).click();
    await page.getByRole("button", { name: ar.checkout.fulfillment.governorate, exact: true }).click();
    await page.getByRole("listbox", { name: ar.checkout.fulfillment.governorate }).getByRole("option").nth(1).click();
    await page.locator('input[name="area"]').fill("منطقة الاختبار");
    await page.locator('input[name="street"]').fill("شارع الاختبار");
    await page.locator('input[name="deliveryFee"]').fill("0");
  }

  if (method !== "Cash") {
    await page.getByRole("group", { name: pos.payments.method }).getByRole("button", { name: ar.admin.orders.methods[method], exact: true }).click();
  }
  await page.getByRole("button", { name: pos.payments.fill }).click();
  await options.beforeConfirm?.();
  await page.getByRole("button", { name: pos.summary.confirm }).click();
  await expect(page.getByRole("heading", { name: pos.sold.confirmed })).toBeVisible();
}
