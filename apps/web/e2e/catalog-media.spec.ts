import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test("item suggestions do not wait for builds or reload their list with every key", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/ar/products");
  const card = page.getByRole("article").filter({ has: page.getByRole("button", { name: ar.cart.add, exact: true }) }).first();
  const name = (await card.getByRole("link").first().innerText()).trim();
  const search = page.locator('input[role="combobox"]:visible').first();
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  let requests = 0;
  await page.route("**/api/v1/store/assemblies", async (route) => {
    requests++;
    await hold;
    await route.fulfill({ json: [] });
  });
  try {
    await search.fill(name.slice(0, Math.max(2, name.length - 2)));
    await expect(page.getByRole("listbox").getByRole("option").first()).toBeVisible();
    await search.fill(name);
    await expect(page.getByRole("listbox").getByRole("option").filter({ hasText: name }).first()).toBeVisible();
    expect(requests).toBe(1);
  } finally {
    release();
  }
});

test("returning from details keeps the search and restores the catalog position", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/products?condition=New");
  const card = page.getByRole("article").filter({ has: page.getByRole("button", { name: ar.cart.add, exact: true }) }).last();
  const link = card.getByRole("link").first();
  await link.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  const url = page.url();
  await link.click();
  await expect(page).toHaveURL(/\/p\//);
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(link).toBeInViewport();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 400);
});
