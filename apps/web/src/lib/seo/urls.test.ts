import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { absoluteUrl, indexableLocales, languageAlternates, localizedPath, parseLegacyProductPath, productPath, siteOrigin } from "./urls.ts";

const ORIGIN = "https://mohamedalistore.com";

describe("site urls", () => {
  it("keeps Arabic indexed when English is turned off, regardless of route order", () => {
    for (const locales of [["ar", "en"], ["en", "ar"]]) {
      assert.deepEqual(indexableLocales(locales, false), ["ar"]);
      assert.deepEqual(indexableLocales(locales, true), locales);
    }
  });

  it("reads the origin without a trailing slash and falls back to localhost", () => {
    assert.equal(siteOrigin("https://mohamedalistore.com/"), ORIGIN);
    assert.equal(siteOrigin(""), "http://localhost:3100");
    const previous = process.env.NEXT_PUBLIC_SITE_URL;
    try {
      delete process.env.NEXT_PUBLIC_SITE_URL;
      assert.equal(siteOrigin(), "http://localhost:3100");
      process.env.NEXT_PUBLIC_SITE_URL = "https://preview.example.org/";
      assert.equal(siteOrigin(), "https://preview.example.org");
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = previous;
    }
  });

  it("puts Arabic under /ar and keeps English unprefixed", () => {
    assert.equal(localizedPath("en", "/faq"), "/faq");
    assert.equal(localizedPath("ar", "/faq"), "/ar/faq");
    assert.equal(localizedPath("ar", "/"), "/ar");
    assert.equal(absoluteUrl(localizedPath("ar", productPath("rtx-3060-12gb-pny")), ORIGIN), `${ORIGIN}/ar/p/rtx-3060-12gb-pny`);
  });

  it("lists every locale and x-default (English) as absolute alternates", () => {
    assert.deepEqual(languageAlternates("/products?category=gpu", ["ar", "en"], ORIGIN), {
      ar: `${ORIGIN}/ar/products?category=gpu`,
      en: `${ORIGIN}/products?category=gpu`,
      "x-default": `${ORIGIN}/products?category=gpu`
    });
  });

  it("recognises old MA product links in any locale and nothing else", () => {
    assert.deepEqual(parseLegacyProductPath("/products/MA-0142"), { locale: "en", code: "MA-0142" });
    assert.deepEqual(parseLegacyProductPath("/en/products/ma0142/"), { locale: "en", code: "ma0142" });
    assert.deepEqual(parseLegacyProductPath("/ar/products/MA-7"), { locale: "ar", code: "MA-7" });
    assert.equal(parseLegacyProductPath("/products"), null);
    assert.equal(parseLegacyProductPath("/products/rtx-3060"), null);
    assert.equal(parseLegacyProductPath("/p/ma-0142"), null);
  });
});
