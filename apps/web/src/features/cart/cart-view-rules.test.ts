import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CartLine } from "./cart-rules.ts";
import { cartLineHref, cartLineId, cartLineSpec, findCartLine, freeShippingProgress, opensMiniCart } from "./cart-view-rules.ts";

const labels = {
  condition: { New: "New", Used: "Used" },
  build: "Ready build",
  option: { WithBoard: "With a motherboard", InBuild: "Inside a build" }
} as const;

const item: CartLine = {
  kind: "Item", code: "MA-0142", modelName: "RTX 4060", condition: "Used", warrantyLabel: "6 months", thumbnailStorageKey: null,
  priceOption: "Alone", unitPrice: 100, quantity: 1, maxQuantity: 1
};
const build: CartLine = { ...item, kind: "Build", code: "BLD-0007", condition: null, warrantyLabel: null, priceOption: "InBuild" };

describe("cart line view rules", () => {
  it("tells two price options of one code apart", () => {
    assert.notEqual(cartLineId(item), cartLineId({ ...item, priceOption: "WithBoard" }));
    assert.equal(findCartLine([item, build], cartLineId(build)), build);
    assert.equal(findCartLine([item], "x:Alone"), undefined);
  });

  it("links a build to its page and an item to its old path", () => {
    assert.equal(cartLineHref(build), "/builds/BLD-0007");
    assert.equal(cartLineHref(item), "/products/MA-0142");
  });

  it("words the spec line from condition and option, with no code", () => {
    assert.equal(cartLineSpec(item, labels, false), "Used");
    assert.equal(cartLineSpec({ ...item, condition: "New", priceOption: "WithBoard" }, labels, false), "New · With a motherboard");
    assert.equal(cartLineSpec(build, labels, false), "Ready build");
  });

  it("shows the warranty label only while warranty is visible", () => {
    assert.equal(cartLineSpec(item, labels, true), "Used · 6 months");
    assert.equal(cartLineSpec(item, labels, false), "Used");
  });

  it("measures the way to free shipping", () => {
    assert.equal(freeShippingProgress(null, 500), 0);
    assert.equal(freeShippingProgress(1000, 250), 25);
    assert.equal(freeShippingProgress(1000, 5000), 100);
    assert.equal(freeShippingProgress(1000, -5), 0);
  });

  it("opens the mini cart on wide screens, except on the cart and checkout pages", () => {
    assert.equal(opensMiniCart("/products", true), true);
    assert.equal(opensMiniCart("/products", false), false);
    assert.equal(opensMiniCart("/cart", true), false);
    assert.equal(opensMiniCart("/checkout/success", true), false);
    assert.equal(opensMiniCart("/cartridges", true), true);
  });
});
