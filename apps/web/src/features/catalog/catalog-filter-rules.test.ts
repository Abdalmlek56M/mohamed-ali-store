import assert from "node:assert/strict";
import { test } from "node:test";
import { BRAND_PREVIEW, priceBounds, visibleBrands } from "./catalog-filter-rules.ts";

const brands = Array.from({ length: 12 }, (_, i) => ({ slug: `b${i + 1}` }));

test("a short brand list is shown whole", () => {
  assert.equal(visibleBrands(brands.slice(0, BRAND_PREVIEW), null, false).length, BRAND_PREVIEW);
});

test("a long brand list is cut to the preview until expanded", () => {
  assert.equal(visibleBrands(brands, null, false).length, BRAND_PREVIEW);
  assert.equal(visibleBrands(brands, null, true).length, brands.length);
});

test("the selected brand stays visible even when it is past the preview", () => {
  const shown = visibleBrands(brands, "b11", false);
  assert.equal(shown.length, BRAND_PREVIEW);
  assert.equal(shown.at(-1)?.slug, "b11");
});

test("price inputs become bounds; blanks and junk mean no bound", () => {
  assert.deepEqual(priceBounds("1000", "5000"), { min: 1000, max: 5000 });
  assert.deepEqual(priceBounds("", "5000"), { min: null, max: 5000 });
  assert.deepEqual(priceBounds("abc", " "), { min: null, max: null });
  assert.deepEqual(priceBounds("-5", "10"), { min: null, max: 10 });
});

test("a minimum above the maximum swaps them", () => {
  assert.deepEqual(priceBounds("9000", "3000"), { min: 3000, max: 9000 });
});
