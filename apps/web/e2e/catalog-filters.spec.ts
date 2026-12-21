import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";
import { SIGNED_OUT } from "./support/env";

test.use({ storageState: SIGNED_OUT });

for (const width of [360, 1440]) {
  test(`catalog category links preserve stock filters and browser history at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/ar/products?stock=in");
    const drawer = page.getByRole("dialog", { name: ar.catalog.filters.title });
    if (width === 360) {
      await page.getByRole("button", { name: new RegExp(ar.catalog.filters.open) }).click();
      await expect(drawer).toBeVisible();
    }
    const scope = width === 360 ? drawer : page;
    const category = scope.locator('a[href*="category="][href*="stock=in"]:visible').first();
    const href = await category.getAttribute("href");
    if (!href) throw new Error("Category link missing");
    const selected = new URL(href, page.url()).searchParams.get("category");
    expect(selected).toBeTruthy();
    await category.click();
    await expect(page).toHaveURL(url => url.searchParams.get("category") === selected && url.searchParams.get("stock") === "in");
    await expect(drawer).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL(/\/ar\/products\?stock=in$/);
    await expect(drawer).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
}
