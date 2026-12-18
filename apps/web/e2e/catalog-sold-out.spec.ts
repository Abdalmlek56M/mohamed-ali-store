import { expect, test } from "@playwright/test";
import { getJson } from "./support/api";
import { SIGNED_OUT } from "./support/env";
import { ar } from "./support/copy";
import { sellAtCounter } from "./support/pos";

interface StorePage {
  items: { slug: string; code: string; modelName: string; condition: string; available: number }[];
}

test("a sold part stays in the catalog, after the available ones, and the old sold page is gone", async ({ page, request, browser }) => {
  // A used part is a single piece: selling it at the counter leaves it sold out.
  const { items } = await getJson<StorePage>(request, "/api/v1/store/items?pageSize=48&condition=Used&inStock=true");
  const part = items.at(-1);
  if (!part) throw new Error("The demo store has no used part in stock; reset the demo data.");
  const visitor = await browser.newPage({ storageState: SIGNED_OUT, viewport: { width: 360, height: 800 } });
  try {
    await visitor.goto(`/ar/p/${part.slug}`);
    const panel = visitor.locator("[data-mas-stock]").first();
    await expect(panel).toHaveAttribute("data-mas-stock", "in");
    await sellAtCounter(page, part.code);
    await expect(panel).toHaveAttribute("data-mas-stock", "out", { timeout: 8_000 });
  } finally {
    await visitor.close();
  }

  await page.goto(`/ar/products?search=${encodeURIComponent(part.code)}`);
  const card = page.getByRole("article").filter({ hasText: part.modelName });
  await expect(card.getByText("نفد", { exact: true })).toBeVisible();

  await page.goto("/ar/products");
  const cards = page.getByRole("article");
  await expect(cards.first().getByRole("button", { name: ar.cart.add })).toBeVisible();
  await page.getByRole("checkbox", { name: ar.catalog.filters.inStock }).click();
  await expect(page).toHaveURL(/stock=in/);
  await expect(cards.filter({ hasText: "نفد" })).toHaveCount(0);

  const sold = await page.goto("/ar/sold");
  expect(sold?.status()).toBe(404);
});
