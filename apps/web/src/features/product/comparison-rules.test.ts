import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { comparisonAttributes, comparisonData, unitQuote } from "./comparison-rules.ts";
import { productJsonLd } from "../../lib/seo/structured-data.ts";

const prices = { alone: 1599.75, withBoard: 1400, inBuild: 1300 };
const listing = { prices, priceOptions: ["WithBoard", "Alone"], offerPrice: 1499.25 };

describe("public price comparison", () => {
  it("separates the chosen tier from the standalone offer, preserving decimal amounts", () => {
    const data = comparisonData(listing, "cpu", "AMD");
    const attrs = comparisonAttributes(data);
    assert.equal(attrs["data-price-option"], "WithBoard");
    assert.equal(unitQuote(listing, "WithBoard").price, 1400);
    assert.equal(attrs["data-standalone-price"], "1499.25");
    assert.equal(attrs["data-standalone-previous-price"], "1599.75");
    assert.equal(attrs["data-currency"], "EGP");
    assert.equal(attrs["data-category"], "cpu");
    assert.equal(attrs["data-brand"], "AMD");
  });

  it("never turns conditional, missing or unknown options into standalone offers", () => {
    for (const priceOptions of [["WithBoard"], ["InBuild"], ["WithBoard", "InBuild"], ["Other"], [], null, undefined]) {
      const data = comparisonData({ ...listing, priceOptions });
      assert.equal(data.standalone, undefined);
      assert.equal(comparisonAttributes(data)["data-standalone-price"], undefined);
    }
    const schema = productJsonLd({ name: "CPU", price: null, images: [], url: "/p/cpu", organizationId: "#org", available: true });
    assert.equal(schema.name, "CPU");
    assert.ok(!("offers" in schema));
  });

  it("does not advertise invalid amounts, round discounts up or fabricate a former price", () => {
    for (const offerPrice of [null, 0, -1, prices.alone, 1800]) {
      const attrs = comparisonAttributes(comparisonData({ ...listing, offerPrice }));
      assert.equal(attrs["data-standalone-price"], "1599.75");
      assert.equal(attrs["data-standalone-previous-price"], undefined);
    }
    for (const alone of [0, -1, NaN, Infinity]) {
      assert.equal(comparisonData({ ...listing, offerPrice: null, prices: { ...prices, alone } }).standalone, undefined);
    }
  });
});
