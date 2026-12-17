import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseLocaleCookie, resolvePreferredRedirect } from "./locale-preference.ts";

describe("locale-preference", () => {
  it("parses valid locale cookie values only", () => {
    assert.equal(parseLocaleCookie("ar"), "ar");
    assert.equal(parseLocaleCookie("en"), "en");
    assert.equal(parseLocaleCookie("fr"), null);
    assert.equal(parseLocaleCookie(undefined), null);
  });

  it("keeps first-time visitors and English preference on default English routes", () => {
    assert.equal(resolvePreferredRedirect("/", "", undefined), null);
    assert.equal(resolvePreferredRedirect("/admin/orders", "", "en"), null);
    assert.equal(resolvePreferredRedirect("/products", "?condition=Used", null), null);
  });

  it("redirects unprefixed Store, Admin, and Cashier routes to /ar when user chose Arabic", () => {
    assert.equal(resolvePreferredRedirect("/", "", "ar"), "/ar");
    assert.equal(resolvePreferredRedirect("/admin", "", "ar"), "/ar/admin");
    assert.equal(resolvePreferredRedirect("/admin/pos", "", "ar"), "/ar/admin/pos");
    assert.equal(resolvePreferredRedirect("/products", "?condition=Used", "ar"), "/ar/products?condition=Used");
  });

  it("never loops on paths that already have /ar or /en", () => {
    assert.equal(resolvePreferredRedirect("/ar", "", "ar"), null);
    assert.equal(resolvePreferredRedirect("/ar/admin", "", "ar"), null);
    assert.equal(resolvePreferredRedirect("/en/products", "", "ar"), null);
  });
});
