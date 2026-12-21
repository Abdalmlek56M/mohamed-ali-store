import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { galleryStep, previousTotal, productStock, purchaseFeatures, purchaseMode, showsQuantity, showsStickyBar, wrapIndex } from "./product-rules.ts";

describe("product page rules", () => {
  it("reads the stock line from the count and the condition", () => {
    assert.deepEqual(productStock(0, "New"), { status: "out" });
    assert.deepEqual(productStock(2, "New"), { status: "low", count: 2 });
    assert.deepEqual(productStock(5, "New"), { status: "in" });
    assert.deepEqual(productStock(1, "Used"), { status: "in" });
  });

  it("picks the main action", () => {
    assert.equal(purchaseMode(true, false), "notify");
    assert.equal(purchaseMode(true, true), "notify");
    assert.equal(purchaseMode(false, true), "build");
    assert.equal(purchaseMode(false, false), "cart");
  });

  it("shows the quantity only for several new pieces sold on their own", () => {
    assert.equal(showsQuantity({ available: 3, condition: "New" }, "cart"), true);
    assert.equal(showsQuantity({ available: 1, condition: "New" }, "cart"), false);
    assert.equal(showsQuantity({ available: 3, condition: "Used" }, "cart"), false);
    assert.equal(showsQuantity({ available: 3, condition: "New" }, "build"), false);
  });

  it("strikes the standalone price only when the chosen one is lower", () => {
    assert.equal(previousTotal(1000, 900, 2), 2000);
    assert.equal(previousTotal(900, 900, 1), undefined);
    assert.equal(previousTotal(800, 900, 1), undefined);
  });

  it("leaves the ways to pay out of the purchase features", () => {
    const facts = { hasShippingRates: true, pickupEnabled: true, cashOnDelivery: true, paymentMethodCount: 3 };
    assert.deepEqual(purchaseFeatures(facts), ["delivery", "pickup", "cash"]);
    assert.deepEqual(purchaseFeatures({ ...facts, pickupEnabled: false, cashOnDelivery: false }), ["delivery"]);
  });

  it("wraps the photo index both ways", () => {
    assert.equal(wrapIndex(0, -1, 5), 4);
    assert.equal(wrapIndex(4, 1, 5), 0);
    assert.equal(wrapIndex(2, 1, 5), 3);
    assert.equal(wrapIndex(0, 1, 0), 0);
  });

  it("shows the phone bar only after the button scrolled out above", () => {
    assert.equal(showsStickyBar({ isIntersecting: true, top: 300 }), false);
    assert.equal(showsStickyBar({ isIntersecting: false, top: 900 }), false);
    assert.equal(showsStickyBar({ isIntersecting: false, top: -40 }), true);
  });
});

it("advances gallery photos in the reading direction and ignores page scrolls", () => {
  assert.equal(galleryStep(60, 10, true), 1);
  assert.equal(galleryStep(-60, 10, true), -1);
  assert.equal(galleryStep(-60, 10, false), 1);
  assert.equal(galleryStep(60, 10, false), -1);
  assert.equal(galleryStep(60, 120, true), 0);
  assert.equal(galleryStep(30, 0, false), 0);
});
