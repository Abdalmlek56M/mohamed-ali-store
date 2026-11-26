import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { orderTotal, paymentOptions, upfrontNotes } from "./checkout-view-rules.ts";

const all = { cash: true, instaPay: true, wallet: true };

describe("checkout view rules", () => {
  it("offers only the methods that are on, with their payment marks", () => {
    assert.deepEqual(paymentOptions({ cash: true, instaPay: false, wallet: true }), [
      { method: "CashOnDelivery", mark: "cash" },
      { method: "Wallet", mark: "wallet" }
    ]);
    assert.deepEqual(paymentOptions({ cash: false, instaPay: false, wallet: false }), []);
  });

  it("says nothing about advance payment when nothing is due upfront", () => {
    assert.deepEqual(upfrontNotes({ depositThreshold: 0, depositPercent: 0, shippingPaidUpfront: false }, all, false), []);
  });

  it("says pickup is paid on pickup, whatever the delivery rules are", () => {
    assert.deepEqual(upfrontNotes({ depositThreshold: 5000, depositPercent: 20, shippingPaidUpfront: true }, all, true), [{ key: "pickup" }]);
  });

  it("lists the shipping, the deposit rule, the transfer and the cash rest for delivery", () => {
    const notes = upfrontNotes({ depositThreshold: 5000, depositPercent: 20, shippingPaidUpfront: true }, all, false);
    assert.deepEqual(notes.map((note) => note.key), ["shipping", "deposit", "transfer", "rest"]);
    assert.deepEqual(notes[1], { key: "deposit", threshold: 5000, percent: 20 });
  });

  it("asks a deposit on every order when there is no threshold, and skips what is switched off", () => {
    const notes = upfrontNotes({ depositThreshold: 0, depositPercent: 30, shippingPaidUpfront: false }, { cash: false, instaPay: true, wallet: false }, false);
    assert.deepEqual(notes, [{ key: "depositAll", percent: 30 }, { key: "transfer" }]);
  });

  it("adds shipping to the discounted items once the shipping is known", () => {
    assert.equal(orderTotal(1000, 100, 60), 960);
    assert.equal(orderTotal(1000, 0, null), 1000);
  });
});
