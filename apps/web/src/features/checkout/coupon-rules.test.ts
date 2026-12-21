import { test } from "node:test";
import assert from "node:assert/strict";
import { couponContext, couponResult } from "./coupon-rules.ts";
import type { CartLine } from "../cart/cart-rules.ts";

const line: CartLine = {
  kind: "Item", code: "MA-0001", quantity: 1, unitPrice: 100, priceOption: "Alone", condition: "New",
  warrantyLabel: null, modelName: "CPU", thumbnailStorageKey: null, maxQuantity: 2
};

test("coupon context follows a corrected phone, account and cart at the same total", () => {
  const guest = couponContext([line], "01012345678", null);
  assert.deepEqual(guest, couponContext([line], "+20 1012345678", null));
  assert.deepEqual(guest, couponContext([line], "٠١٠١٢٣٤٥٦٧٨", null));
  assert.notEqual(guest.key, couponContext([line], "01012345679", null).key);
  assert.notEqual(guest.key, couponContext([line], "01012345678", "customer").key);
  assert.notEqual(guest.key, couponContext([{ ...line, code: "MA-0002" }], "01012345678", null).key);
  assert.notEqual(guest.key, couponContext([{ ...line, priceOption: "WithBoard" }], "01012345678", null).key);
  assert.equal(couponContext([line], "01012", null).incomplete, true);
  assert.equal(couponContext([line], "", null).incomplete, false);
});

test("a rejected or missing coupon grants no discount and reports the refusal", () => {
  assert.deepEqual(couponResult("SAVE", { discount: 50, problem: "AlreadyUsed" }), { applied: null, problem: "AlreadyUsed" });
  assert.equal(couponResult("SAVE", null).applied, null);
  assert.equal(couponResult("SAVE", { discount: 20, problem: null }).applied?.discount, 20);
});
