import { expect, test } from "@playwright/test";

// A public reader gets the server HTML only, without a session, images, scripts or API calls.
test.use({ javaScriptEnabled: false, storageState: { cookies: [], origins: [] } });

for (const prefix of ["", "/ar"]) {
  for (const view of ["grid", "list"]) {
    test(`public comparison selectors on ${prefix || "/en"} catalog and detail (${view})`, async ({ page }) => {
      await page.route("**/*", route => route.request().isNavigationRequest() ? route.continue() : route.abort());
      const response = await page.goto(`${prefix}/products?view=${view}`);
      expect(response?.status()).toBe(200);
      const list = page.locator(".product-list");
      await expect(list).toHaveAttribute("data-page", "1");
      const cards = list.locator("article.product-card[data-comparison-version='1']");
      const card = cards.first();
      await expect(card).toHaveAttribute("data-currency", "EGP");
      await expect(card).toHaveAttribute("data-mas-condition", /^(new|used)$/);
      await expect(card).toHaveAttribute("data-mas-stock", /^(in|low|out)$/);
      await expect(card.locator(".product-price")).toHaveCount(1);
      const name = card.locator("a.product-title.product-link");
      const href = await name.getAttribute("href");
      expect(href?.startsWith(prefix + "/p/")).toBe(true);
      const title = await name.textContent();
      const price = await card.getAttribute("data-standalone-price");
      const slug = await card.getAttribute("data-mas-product-id");
      if (price !== null) expect(price).toMatch(/^\d+\.\d{2}$/);
      if (Number(await list.getAttribute("data-total")) > await cards.count()) {
        // Next may stream the anchor separately from its parent nav before hydration.
        await expect(page.locator("a[rel=next]")).toHaveAttribute("href", /[?&]page=2(&|$)/);
      }

      expect((await page.goto(href!))?.status()).toBe(200);
      const main = page.locator(".product-page[data-comparison-version='1']");
      await expect(main).toHaveCount(1);
      expect(await main.getAttribute("data-mas-product-id")).toBe(slug);
      expect(await main.locator("h1.product-title").textContent()).toBe(title);
      expect(await main.getAttribute("data-standalone-price")).toBe(price);
      const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
      const product = scripts.flatMap(value => JSON.parse(value)).find(value => value["@type"] === "Product");
      expect(product?.name).toBe(title);
      if (price === null) expect(product.offers).toBeUndefined();
      else expect(product.offers).toMatchObject({ price, priceCurrency: "EGP" });
    });
  }
}
