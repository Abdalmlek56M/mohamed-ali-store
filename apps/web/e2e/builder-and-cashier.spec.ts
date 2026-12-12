import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test("PC builder opens a slot, sorts options by price, loads a ready build, and opens price quote", async ({ page }) => {
  await page.goto("/ar/builder");
  await expect(page.getByRole("heading", { level: 1, name: ar.builder.title })).toBeVisible();

  // Desktop opens the first empty slot (CPU) automatically; exercise the new price sort dropdown.
  const sortSelect = page.getByRole("combobox", { name: ar.builder.options.sort.label });
  await expect(sortSelect).toBeVisible();
  await sortSelect.selectOption("priceAsc");

  // Load a ready build directly into the builder via the quick-start button.
  await page.getByRole("group", { name: "ابدأ من تجميعة جاهزة" }).getByRole("link").first().click();
  await expect(page).toHaveURL(/parts=MA-/);

  // Price quote link becomes available once parts are loaded (opens in a new tab).
  const quoteLink = page.getByRole("link", { name: ar.builder.actions.quote });
  await expect(quoteLink).toBeVisible();
  const [quotePage] = await Promise.all([page.waitForEvent("popup"), quoteLink.click()]);
  await expect(quotePage).toHaveURL(/\/builder\/quote/);
  await expect(quotePage.getByRole("button", { name: ar.builder.quote.print })).toBeVisible();
  await quotePage.close();

  // Ready builds list & detail page.
  await page.goto("/ar/builds");
  await expect(page.getByRole("heading", { level: 1, name: ar.builds.title })).toBeVisible();
  const firstBuild = page.getByRole("article").first().getByRole("link").first();
  await expect(firstBuild).toBeVisible();
  await firstBuild.click();
  await expect(page).toHaveURL(/\/builds\/BLD-/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("standalone cashier screen switches between POS, pickup hand-over, and order lookup", async ({ page }) => {
  await page.goto("/ar/cashier");
  await expect(page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.pos) })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("searchbox", { name: ar.admin.pos.picker.search })).toBeVisible();

  await page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.pickup) }).click();
  await expect(page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.pickup) })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.lookup) }).click();
  await expect(page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.lookup) })).toHaveAttribute("aria-selected", "true");
});
