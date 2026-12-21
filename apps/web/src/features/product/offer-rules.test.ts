import { test } from "node:test";
import assert from "node:assert/strict";
import { beforeCoupon, lineAfterOffer, offerSnapshot, previousLineAmount } from "./offer-rules.ts";

test("receipt separates the offer from the coupon already deducted by the server", () => {
  const line = { quantity: 1, originalUnitPrice: 6500, offerUnitPrice: 5800, lineTotal: 6500 };
  const order = { subtotal: 5750, couponDiscount: 50, deliveryFee: 20, total: 5770 };
  assert.equal(lineAfterOffer(line), 5800);
  assert.equal(beforeCoupon(order), 5800);
  assert.equal(beforeCoupon(order) - order.couponDiscount + order.deliveryFee, order.total);
  assert.equal(beforeCoupon({ ...order, subtotal: 5800 }), 5800);
  assert.equal(beforeCoupon({ subtotal: 0.1, couponDiscount: 0.2, deliveryFee: 0.2, total: 0.3 }), 0.3);
});

test("legacy orders do not invent an offer and multi-unit amounts use the saved unit prices", () => {
  const line = { lineTotal: 110, quantity: 2, originalUnitPrice: 55 };
  assert.equal(lineAfterOffer(line), 110);
  assert.equal(offerSnapshot(line), null);
  assert.equal(previousLineAmount(line), undefined);
  assert.equal(previousLineAmount({ ...line, offerUnitPrice: 50.05 }), 110);
  assert.equal(lineAfterOffer({ ...line, offerUnitPrice: 50.05 }), 100.10);
});
