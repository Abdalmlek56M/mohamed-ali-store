import { expect, test } from "@playwright/test";
import { BASE_URL, SIGNED_OUT } from "./support/env";

test.use({ storageState: SIGNED_OUT, reducedMotion: "reduce" });
test.skip(process.env.A12_ISOLATED !== "1" || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
  "Run against the local production build with a populated public catalog.");

for (const width of [360, 1440]) {
  test(`scrolling leaves product details unloaded until a card is opened at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const requests: string[] = [];
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/ar/p/") && url.searchParams.has("_rsc")) requests.push(url.pathname);
    });
    await page.goto("/ar/products");
    const cards = page.locator("article.mas-product-card");
    await expect(cards.nth(5)).toBeVisible();
    const link = cards.first().locator("a.mas-product-title");
    const href = await link.getAttribute("href");
    if (!href) throw new Error("Missing public product link");
    await expect(cards.first().locator("a").first()).toHaveAttribute("href", href);
    await cards.last().scrollIntoViewIfNeeded();
    await link.scrollIntoViewIfNeeded();
    // Idle time is the observation window for Next's production prefetch scheduler.
    await page.waitForTimeout(1500);
    expect(requests).toEqual([]);
    await link.click();
    await expect(page).toHaveURL(new URL(href, BASE_URL).href);
    await expect(page.locator(".mas-product-detail")).toBeVisible();
    expect(requests).toContain(href);
  });
}
