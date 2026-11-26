import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALL_PAYMENT_METHODS, enabledPaymentMethods } from "./payment-marks-rules.ts";

describe("payment-marks-rules", () => {
  it("lists all five supported payment marks in canonical order", () => {
    assert.deepEqual(ALL_PAYMENT_METHODS, ["cash", "instaPay", "wallet", "bankTransfer", "card"]);
  });

  it("returns only the payment methods enabled in storefront settings", () => {
    assert.deepEqual(enabledPaymentMethods({ cash: true, instaPay: true, wallet: false }), ["cash", "instaPay"]);
    assert.deepEqual(enabledPaymentMethods({ cash: false, instaPay: false, wallet: false }), []);
    assert.deepEqual(
      enabledPaymentMethods({ cash: true, instaPay: true, wallet: true, bankTransfer: true, card: true }),
      ["cash", "instaPay", "wallet", "bankTransfer", "card"]
    );
  });
});
