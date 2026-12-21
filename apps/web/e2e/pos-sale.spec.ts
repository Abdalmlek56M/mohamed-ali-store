import { expect, test } from "@playwright/test";
import { receiveNewPart } from "./support/purchase";
import { ar } from "./support/copy";
import { uniqueName, uniquePhone } from "./support/names";
import { sellAtCounter } from "./support/pos";

test("a counter sale is paid in cash and confirmed", async ({ page }) => {
  await sellAtCounter(page, (await receiveNewPart(page)).code);
  await expect(page.getByRole("link", { name: ar.admin.pos.sold.openOrder })).toBeVisible();
});

test("phone sale keeps the draft across steps, validates details and confirms once from payment", async ({ page }) => {
  const pos = ar.admin.pos;
  const part = await receiveNewPart(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/cashier");
  await page.getByRole("searchbox", { name: pos.picker.search }).fill(part.code);
  await page.getByRole("listitem").filter({ hasText: part.code }).getByRole("button", { name: pos.picker.add }).click();
  await expect(button(pos.summary.confirm)).toHaveCount(0);
  await noOverflow();
  await button(pos.mobile.openCart).click();
  await button(pos.mobile.review).click();
  const name = page.getByLabel(pos.customer.name, { exact: true });
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await name.fill(uniqueName("عميل كاشير"));
  const phone = uniquePhone();
  await page.getByLabel(pos.customer.phone, { exact: true }).fill(phone);
  await noOverflow();
  await button(pos.mobile.backItems).click();
  await button(pos.mobile.openCart).click();
  await expect(page.getByLabel(pos.customer.phone, { exact: true })).toHaveValue(phone);
  await button(pos.mobile.review).click();
  await button(pos.payments.fill).click();
  await noOverflow();
  await button(pos.mobile.backDetails).click();
  await button(pos.mobile.review).click();
  await expect(button(pos.summary.confirm)).toHaveCount(1);
  await button(pos.summary.confirm).click();
  await expect(page.getByRole("heading", { name: pos.sold.confirmed })).toBeVisible();
  await noOverflow();
});
