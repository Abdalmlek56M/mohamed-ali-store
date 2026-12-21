import { expect, type Page } from "@playwright/test";
import { ar } from "./copy";
import { uniqueName, uniquePhone } from "./names";

const purchases = ar.admin.purchases;

/** Create a fresh supplier and save a single-line draft without receiving it. */
export async function newPurchaseDraft(page: Page, options: { serial?: string; warranty?: string; quantity?: number; paid?: number } = {}) {
  const model = uniqueName("E2E Test GPU");

  await page.goto("/ar/admin/purchases/new");
  await page.getByRole("button", { name: purchases.seller.new }).click();
  await page.getByLabel(purchases.seller.name, { exact: true }).fill(uniqueName("بايع اختبار"));
  await page.getByLabel(purchases.seller.phone, { exact: true }).fill(uniquePhone());
  await page.getByRole("button", { name: purchases.seller.save }).click();
  await expect(page.getByRole("button", { name: purchases.seller.change })).toBeVisible();

  const categoryInput = page.getByRole("combobox", { name: ar.admin.inventory.fields.category, exact: true });
  await categoryInput.click();
  await page.getByRole("option").nth(1).click();
  await page.getByLabel(purchases.lines.model, { exact: true }).fill(model);
  await page.getByRole("button", { name: purchases.lines.condition, exact: true }).click();
  await page.getByRole("option", { name: "جديد", exact: true }).click();
  if (options.quantity) await page.getByLabel(purchases.lines.quantity, { exact: true }).fill(String(options.quantity));
  await page.getByLabel(purchases.lines.unitCost).fill("1000");
  await page.getByLabel(purchases.lines.price).fill("1500");
  if (options.serial) await page.getByLabel(purchases.lines.serial, { exact: true }).fill(options.serial);
  if (options.warranty) {
    await page.getByRole("button", { name: ar.admin.inventory.fields.warranty, exact: true }).click();
    await page.getByRole("option", { name: options.warranty, exact: true }).click();
  }
  await page.getByLabel(purchases.payment.paid, { exact: true }).fill(String(options.paid ?? 1000));

  await page.getByRole("button", { name: purchases.actions.saveDraft }).click();
  await expect(page).toHaveURL(/\/admin\/purchases\/[0-9a-f-]{36}$/);

  return model;
}

export async function receiveNewPart(page: Page, options: { serial?: string; warranty?: string; quantity?: number; paid?: number } = {}): Promise<{ model: string; code: string }> {
  const model = await newPurchaseDraft(page, options);
  await page.getByRole("button", { name: purchases.actions.receive, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: purchases.actions.receive }).click();

  const link = page.getByRole("status").getByRole("link", { name: new RegExp(model) });
  const code = (await link.locator("span").first().innerText()).trim();
  expect(code).toMatch(/^MA-\d+$/);
  return { model, code };
}
