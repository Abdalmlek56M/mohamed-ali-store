// Bounded public smoke test. No credentials, browser scripts, retries or store writes.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const origin = "https://mohamedalistore.com";
const browser = await chromium.launch(existsSync(chromium.executablePath()) ? {} : { channel: "msedge" });

async function catalog(prefix) {
  const context = await browser.newContext({ javaScriptEnabled: false, serviceWorkers: "block" });
  const page = await context.newPage();
  await page.route("**/*", route => {
    const request = route.request();
    return request.resourceType() === "document" && new URL(request.url()).origin === origin
      ? route.continue() : route.abort();
  });
  const open = async url => {
    assert.equal(new URL(url).origin, origin);
    const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
    assert.equal(res?.status(), 200, `HTTP ${res?.status()} on ${url}`);
    assert.equal(page.url(), url);
  };
  const rows = new Map();
  let url = origin + prefix + "/products", pages = 0, pictures = 0;
  while (url && pages < 3) {
    await open(url);
    pages++;
    const cards = await page.locator("article.mas-product-card.product-card").evaluateAll(nodes => nodes.map(n => ({
      ...n.dataset,
      url: n.querySelector("a.product-title.product-link")?.href,
      title: n.querySelector("a.mas-product-title")?.textContent.trim(),
      image: !!n.querySelector("img.product-image[src]"),
      display: n.querySelector(".mas-price-final")?.dataset.masFinalPrice
    })));
    assert.ok(cards.length > 0 && cards.length <= 24, "Unexpected catalog page size");
    for (const card of cards) {
      const id = card.masProductId;
      assert.ok(id && card.title && !rows.has(id), "Missing or repeated product");
      assert.equal(card.url, origin + prefix + "/p/" + id);
      assert.equal(card.comparisonVersion, "1");
      assert.equal(card.currency, "EGP");
      assert.ok(["new", "used"].includes(card.masCondition));
      assert.ok(["in", "low", "out"].includes(card.masStock));
      assert.ok(["Alone", "WithBoard", "InBuild"].includes(card.priceOption));
      assert.ok(Number(card.masPrice) > 0 && Number(card.masPrice) === Number(card.display));
      if (card.standalonePrice !== undefined) assert.ok(Number(card.standalonePrice) > 0);
      if (card.standalonePreviousPrice) assert.ok(Number(card.standalonePreviousPrice) > Number(card.standalonePrice));
      if (card.image) pictures++;
      rows.set(id, [card.masStock, card.masCondition, card.standalonePrice, card.standalonePreviousPrice, card.masPrice, card.priceOption]);
    }
    const next = page.locator('a[rel="next"]');
    url = await next.count() ? await next.first().evaluate(n => n.href) : null;
    if (url) assert.equal(url, origin + prefix + "/products?page=" + (pages + 1));
  }
  const eligible = [...rows].filter(([, [stock,, price]]) => stock !== "out" && price !== undefined);
  const samples = [eligible[0], [...rows].find(([, [stock,, price]]) => stock === "out" || !price)].filter(Boolean);
  for (const [id, [stock, condition, price, previous]] of samples) {
    await open(origin + prefix + "/p/" + id);
    const node = page.locator(".product-page");
    assert.ok((await node.locator("h1.product-title").innerText({ timeout: 3000 })).trim());
    const detail = await node.evaluate(n => ({ ...n.dataset }));
    assert.equal(detail.masProductId, id);
    assert.equal(detail.masStock === "out", stock === "out");
    assert.equal(detail.masCondition, condition);
    assert.equal(detail.standalonePrice, price);
    assert.equal(detail.standalonePreviousPrice, previous);
    const response = await context.request.get(origin + "/api/v1/store/items/" + encodeURIComponent(id), { maxRedirects: 0 });
    assert.equal(response.status(), 200);
    const item = await response.json();
    assert.equal(item.slug, id);
    assert.equal(item.available > 0, stock !== "out");
    const regular = item.prices.alone;
    const discounted = item.offerPrice > 0 && item.offerPrice < regular;
    const alone = item.priceOptions?.includes("Alone") && regular > 0;
    assert.equal(price, alone ? (discounted ? item.offerPrice : regular).toFixed(2) : undefined);
    assert.equal(previous, alone && discounted ? regular.toFixed(2) : undefined);
  }
  await context.close();
  console.log({ locale: prefix || "en", pages, hasMore: !!url, cards: rows.size, pictures,
    eligible: eligible.length, details: samples.length });
  return rows;
}

try {
  assert.deepEqual(await catalog(""), await catalog("/ar"));
} finally {
  await browser.close();
}
