import { expect, test } from "@playwright/test";
import { availablePart, placePickupOrder } from "./support/catalog";
import { ar } from "./support/copy";

const actions = ar.admin.orders.actions;

test("the owner takes a pickup order from new to completed", async ({ page, request }) => {
  const order = await placePickupOrder(request, await availablePart(request, 5));

  await page.goto(`/ar/admin/orders?q=${order.reference}`);
  await page.getByRole("button", { name: order.reference, exact: true }).click();

  const tabs = page.getByRole("dialog").getByRole("tab");
  await tabs.first().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: new RegExp(ar.admin.orders.detail.tabs.items) })).toBeVisible();
  await page.keyboard.press("End");
  await expect(tabs.last()).toBeFocused();
  await page.keyboard.press("Home");
  await expect(tabs.first()).toBeFocused();

  for (const step of [actions.next.Confirmed, actions.next.Preparing, actions.next.Delivered]) {
    await page.getByRole("button", { name: step }).click();
    await expect(page.getByRole("button", { name: step })).toBeHidden();
  }

  await page.getByRole("button", { name: ar.admin.orders.payment.record.button }).click();
  await page.getByRole("dialog").getByRole("button", { name: ar.admin.orders.payment.record.review }).click();
  await page.getByRole("dialog").getByRole("button", { name: ar.admin.orders.payment.record.confirm }).click();
  await expect(page.getByRole("button", { name: actions.complete.button })).toBeEnabled();

  await page.getByRole("button", { name: actions.complete.button }).click();
  await expect(page.getByRole("button", { name: actions.complete.button })).toBeHidden();
});
