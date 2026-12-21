import { expect, test, type Page } from "@playwright/test";
import { ar } from "./support/copy";

async function fitsPhone(page: Page) {
  expect(await page.locator("html").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
}

test("inventory puts lookup before builds and keeps typing, selection and tools usable on a phone", async ({ page }) => {
  const t = ar.admin.inventory;
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/inventory");
  const search = page.getByRole("searchbox", { name: t.search, exact: true });
  const code = page.getByRole("link", { name: /^MA-\d+$/ }).first();
  await expect(code).toBeVisible();
  await expect(search).toBeInViewport();
  const value = (await code.innerText()).trim();
  await search.fill(value);
  await expect(page).toHaveURL(new RegExp("q=" + value));
  await expect(search).toBeFocused();
  const pick = page.getByRole("checkbox", { name: t.pickRow.replace("{code}", value) });
  await pick.check();
  await expect(page.getByRole("button", { name: t.bulk.hide, exact: true })).toBeVisible();
  await page.getByRole("button", { name: t.clearSelection }).click();
  await expect(pick).not.toBeChecked();
  await expect(page.getByRole("button", { name: t.bulk.hide, exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: t.filterTools }).click();
  await page.getByRole("combobox", { name: t.filters.condition, exact: true }).selectOption("New");
  await expect(page).toHaveURL(/condition=New/);
  await page.getByRole("button", { name: t.clearFilters }).click();
  await expect(page).not.toHaveURL(/condition=New/);
  await expect(search).toHaveValue(value);
  await page.getByRole("button", { name: t.tools, exact: true }).click();
  const tools = page.getByRole("dialog", { name: t.tools });
  await tools.getByRole("button", { name: t.printSticker }).click();
  const stickers = page.getByRole("dialog", { name: t.stickers.title });
  await expect(stickers).toBeVisible();
  const qr = stickers.getByRole("button", { name: new RegExp(t.stickers.qr) });
  await qr.click();
  await expect(qr).toHaveAttribute("aria-pressed", "true");
  await stickers.getByRole("button", { name: t.stickers.add }).click();
  await expect(stickers.getByLabel(t.stickers.row.replace("{index}", "2"))).toBeVisible();
  expect(await stickers.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(stickers).not.toBeVisible();
  await expect(tools).not.toBeVisible();
  await expect(search).toHaveValue(value);
  await fitsPhone(page);
});

test("catalog thumbnails leave room for actions and quick view restores the grid", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/products");
  const cards = page.locator("article[data-mas-product-id]");
  const quick = cards.first().getByRole("button", { name: ar.ds.quickView, exact: true });
  await expect(quick).toBeVisible();
  await expect(cards.first().locator("img").first()).toHaveAttribute("loading", "eager");
  await page.evaluate(() => document.fonts.ready);
  // A stock refresh can replace the grid between two locator reads. Inspect one complete render.
  const snapshot = await cards.evaluateAll(nodes => nodes.map(card => ({
    loading: card.querySelector("img")?.getAttribute("loading"),
    overflow: card.scrollWidth - card.clientWidth
  })));
  expect(snapshot.length).toBeGreaterThan(0);
  expect(snapshot[0]?.loading).toBe("eager");
  for (const [index, card] of snapshot.entries()) {
    if (index >= 2 && card.loading !== undefined) expect(card.loading).toBe("lazy");
    expect(card.overflow).toBeLessThanOrEqual(1);
  }
  await quick.click();
  await expect(page.getByRole("dialog").last()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(quick).toBeVisible();
  await fitsPhone(page);
});
