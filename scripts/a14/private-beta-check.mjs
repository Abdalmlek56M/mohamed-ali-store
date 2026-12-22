// Read-only guest acceptance. No login requests, email or checkout submissions.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright";

const local = process.argv.includes("--local");
const origin = local ? "http://localhost:18487" : "https://mohamedalistore.com";
const browser = await chromium.launch(existsSync(chromium.executablePath()) ? {} : { channel: "msedge" });
try {
  if (!local) {
    const api = await browser.newContext({ javaScriptEnabled: false });
    for (const path of ["/", "/ar", "/products", "/ar/checkout", "/admin", "/cashier", "/pc-builder", "/sitemap.xml"]) {
      const res = await api.request.get(origin + path, { maxRedirects: 0 });
      assert.equal(res.status(), 302, path);
      assert.equal(new URL(res.headers().location, origin).href, origin + (path.startsWith("/ar") ? "/ar/beta" : "/beta"));
      assert.match(res.headers()["cache-control"], /no-store/);
    }
    for (const path of ["/api/v1/store/items?pageSize=1", "/api/v1/storefront/settings"]) {
      const res = await api.request.get(origin + path, { maxRedirects: 0 });
      assert.equal(res.status(), 403, path);
    }
    const current = await api.request.get(origin + "/api/v1/identity/me");
    assert.equal(current.status(), 401);
    const csrf = await api.request.get(origin + "/api/v1/identity/antiforgery");
    assert.equal(csrf.status(), 200);
    assert.ok((await csrf.json()).requestToken);
    // Check attributes without storing or logging the value.
    const cookie = csrf.headers()["set-cookie"] ?? "";
    assert.ok(cookie.startsWith("__Host-HardwareStore.CSRF="));
    assert.ok(/; secure/i.test(cookie) && /; httponly/i.test(cookie) && /; path=\//i.test(cookie));
    const robots = await api.request.get(origin + "/robots.txt");
    assert.match(await robots.text(), /Disallow: \/\s*$/);
    const health = await api.request.get(origin + "/health");
    assert.equal(health.status(), 200);
    await api.close();
    console.log("Guest redirects, API denials, robots and readiness OK");
  }
  for (const [prefix, width, dir] of [["/ar", 360, "rtl"], ["", 1440, "ltr"]]) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, serviceWorkers: "block" });
    const errors = [];
    page.on("pageerror", e => errors.push(e.name));
    if (local) await page.route("**/api/v1/identity/me", route => route.fulfill({ status: 401 }));
    const response = await page.goto(origin + prefix + "/beta", { waitUntil: "domcontentloaded" });
    assert.equal(response.status(), 200);
    const headers = response.headers();
    assert.match(headers["content-security-policy"], /frame-ancestors 'none'/);
    assert.match(headers["content-security-policy"], /object-src 'none'/);
    assert.equal(headers["x-content-type-options"], "nosniff");
    if (!local) {
      assert.match(headers["cache-control"], /no-store/);
      assert.match(headers["x-robots-tag"], /noindex/);
      assert.match(headers["strict-transport-security"], /max-age=31536000/);
    }
    const html = await response.text();
    assert.match(html, /data-private-beta/);
    assert.doesNotMatch(html, /mas-product-card|data-comparison-version/);
    assert.equal(await page.locator("html").getAttribute("dir"), dir);
    const login = page.getByRole("button", { name: prefix ? /تسجيل دخول/ : /Sign in/ });
    await login.waitFor({ timeout: 12000 });
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert.ok(await fits());
    await login.click({ timeout: 12000 });
    await page.locator('input[type="email"]').waitFor({ timeout: 8000 });
    assert.ok(await fits());
    assert.deepEqual(errors, []);
    console.log(dir, width, "beta page and email form OK");
    await page.close();
  }
} finally {
  await browser.close();
}
