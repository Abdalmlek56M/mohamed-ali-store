import assert from "node:assert/strict";
import { it } from "node:test";
import { isLiveRead } from "./read-cache-rules.ts";

it("bypasses five-minute caching for prices, availability, campaigns and settings", () => {
  for (const path of ["store/items?search=x", "store/items/ma-0001", "catalog/categories", "catalog/brands",
    "store/assemblies", "storefront/settings", "storefront/shipping-rates", "content/banners", "content/offers"]) {
    assert.equal(isLiveRead("http://127.0.0.1:8099/api/v1/" + path), true, path);
  }
});

it("does not turn unrelated public content into live queries", () => {
  assert.equal(isLiveRead("/api/v1/content/faqs"), false);
  assert.equal(isLiveRead("/api/v1/content/policies/returns"), false);
});
