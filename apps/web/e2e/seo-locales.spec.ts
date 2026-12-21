import { expect, test } from "@playwright/test";
import { SIGNED_OUT } from "./support/env";
import { siteOrigin } from "../src/lib/seo/urls";

test.use({ storageState: SIGNED_OUT });

test("the public share image and crawler directives match the deployed storefront", async ({ request }) => {
  const image = await request.get("/opengraph-image", { maxRedirects: 0 });
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
  const bytes = await image.body();
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  const lines = (await robots.text()).split(/\r?\n/);
  expect(lines).toContain("Sitemap: " + siteOrigin() + "/sitemap.xml");
  expect(lines).toContain("Allow: /api/v1/catalog/media/");
  for (const path of ["admin", "cashier", "account", "cart", "checkout", "login", "builder/quote", "i/", "t/"]) {
    for (const prefix of ["/", "/ar/"]) {
      expect(lines.filter(line => line === "Disallow: " + prefix + path)).toHaveLength(1);
    }
  }
});

test("the sitemap, HTML and language links agree with the configured languages", async ({ request }) => {
  const settings = await request.get("/api/v1/storefront/settings");
  expect(settings.status()).toBe(200);
  const english = (await settings.json()).language.englishEnabled;
  expect(typeof english).toBe("boolean");
  const map = await request.get("/sitemap.xml?part=1");
  expect(map.status()).toBe(200);
  const xml = await map.text();
  const origin = siteOrigin();
  for (const path of ["/ar/faq", "/faq"]) {
    const visible = path === "/ar/faq" || english;
    expect(xml.includes("<loc>" + origin + path + "</loc>")).toBe(visible);
    const response = await request.get(path, { headers: { "User-Agent": "Twitterbot/1.0" }, maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers().link ?? "").not.toMatch(/hreflang=/i);
    const html = await response.text();
    expect(/<meta name="robots" content="[^"]*noindex/.test(html)).toBe(!visible);
    const links = [...html.matchAll(/<link rel="alternate" href[Ll]ang="([^"]+)" href="([^"]+)"/g)];
    expect(Object.fromEntries(links.map(match => [match[1], match[2]]))).toEqual(english ? {
      ar: origin + "/ar/faq", en: origin + "/faq", "x-default": origin + "/faq"
    } : {});
  }
});

test("English and Arabic public routes serve the correct language and sharing URLs without redirects", async ({ request }) => {
  const site = new URL(siteOrigin());
  for (const locale of ["en", "ar"]) {
    for (const suffix of ["", "/products", "/builder"]) {
      const path = ((locale === "ar" ? "/ar" : "") + suffix) || "/";
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path + " redirected to " + response.headers().location).toBe(200);
      const html = await response.text();
      expect(html).toMatch(new RegExp('<html[^>]+lang="' + locale + '"'));
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      expect(canonical).toBeTruthy();
      expect(new URL(canonical!).href).toBe(new URL(path, site).href);
      for (const name of ["og:image", "twitter:image"]) {
        const image = html.match(new RegExp('<meta (?:name|property)="' + name + '" content="([^"]+)"'))?.[1];
        expect(image, path + " " + name).toBeTruthy();
        expect(new URL(image!).origin).toBe(site.origin);
      }
    }
  }
});

test("the default locale prefix and an explicit Arabic preference keep search filters", async ({ request }) => {
  const query = "?q=cpu&page=2";
  for (const [from, to, cookie] of [
    ["/en/products", "/products", "mas_locale=en"],
    ["/products", "/ar/products", "mas_locale=ar"]
  ] as const) {
    const response = await request.get(from + query, { headers: { Cookie: cookie }, maxRedirects: 0 });
    expect(response.status()).toBe(307);
    const target = new URL(response.headers().location!, response.url());
    expect(target.pathname + target.search).toBe(to + query);
    const follow = await request.get(to + query, { headers: { Cookie: cookie }, maxRedirects: 0 });
    expect(follow.status()).toBe(200);
  }
});
