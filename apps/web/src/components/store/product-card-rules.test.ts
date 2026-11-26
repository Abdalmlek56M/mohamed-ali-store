import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { discountPercent } from "./product-card-rules.ts";

describe("discountPercent", () => {
  it("rounds to whole percent", () => {
    assert.equal(discountPercent(16200, 17100), 5);
    assert.equal(discountPercent(750, 1000), 25);
  });

  it("returns null without a real discount", () => {
    assert.equal(discountPercent(1000, null), null);
    assert.equal(discountPercent(1000, undefined), null);
    assert.equal(discountPercent(1000, 1000), null);
    assert.equal(discountPercent(1000, 900), null);
    assert.equal(discountPercent(9990, 10000), null);
  });
});
