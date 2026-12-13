import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canExtend,
  canInspect,
  canVoid,
  endingSoon,
  extendMonths,
  nonNegativeAmount,
  refundAmount,
  returnCategoryKey,
  returnCategoryTone,
  returnStatusKey,
  supplierSettlementKey,
  warrantyStatusKey,
  warrantyTone
} from "./aftersales-rules.ts";

describe("warranty rules", () => {
  it("reads an unknown status as expired", () => {
    assert.equal(warrantyStatusKey("Active"), "Active");
    assert.equal(warrantyStatusKey("Weird"), "Expired");
  });

  it("flags only active warranties with 30 days or fewer left", () => {
    assert.equal(endingSoon({ status: "Active", daysLeft: 30 }), true);
    assert.equal(endingSoon({ status: "Active", daysLeft: 31 }), false);
    assert.equal(endingSoon({ status: "Active", daysLeft: null }), false);
    assert.equal(endingSoon({ status: "Expired", daysLeft: 0 }), false);
  });

  it("picks the badge tone", () => {
    assert.equal(warrantyTone({ status: "Void", daysLeft: null }), "danger");
    assert.equal(warrantyTone({ status: "Expired", daysLeft: 0 }), "neutral");
    assert.equal(warrantyTone({ status: "Active", daysLeft: 10 }), "warning");
    assert.equal(warrantyTone({ status: "Active", daysLeft: 200 }), "success");
  });

  it("extends anything but a void warranty and voids only an active one", () => {
    assert.equal(canExtend({ status: "Expired" }), true);
    assert.equal(canExtend({ status: "Void" }), false);
    assert.equal(canVoid({ status: "Active" }), true);
    assert.equal(canVoid({ status: "Expired" }), false);
  });

  it("accepts 1 to 36 whole months", () => {
    assert.equal(extendMonths("12"), 12);
    assert.equal(extendMonths(" 36 "), 36);
    assert.equal(extendMonths("0"), null);
    assert.equal(extendMonths("37"), null);
    assert.equal(extendMonths("1.5"), null);
    assert.equal(extendMonths(""), null);
  });
});

describe("return rules", () => {
  it("accepts a refund from 0 up to what was paid, with two decimals at most", () => {
    assert.equal(refundAmount("300", 300), 300);
    assert.equal(refundAmount("0", 300), 0);
    assert.equal(refundAmount("12.5", 300), 12.5);
    assert.equal(refundAmount("300.01", 300), null);
    assert.equal(refundAmount("1.234", 300), null);
    assert.equal(refundAmount("-5", 300), null);
    assert.equal(refundAmount("", 300), null);
  });

  it("only a return waiting for inspection can be inspected", () => {
    assert.equal(canInspect({ status: "PendingInspection" }), true);
    assert.equal(canInspect({ status: "Inspected" }), false);
    assert.equal(returnStatusKey("x"), "PendingInspection");
  });

  it("maps return categories, tones, and settlements safely", () => {
    assert.equal(returnCategoryKey("Warranty"), "Warranty");
    assert.equal(returnCategoryKey("Damaged"), "Damaged");
    assert.equal(returnCategoryKey("NotReceived"), "NotReceived");
    assert.equal(returnCategoryKey("Unknown"), null);
    assert.equal(returnCategoryKey(null), null);
    assert.equal(returnCategoryTone("Warranty"), "brand");
    assert.equal(returnCategoryTone("Damaged"), "danger");
    assert.equal(returnCategoryTone("NotReceived"), "warning");
    assert.equal(returnCategoryTone(null), "neutral");
    assert.equal(supplierSettlementKey("DeductFromOwed"), "DeductFromOwed");
    assert.equal(supplierSettlementKey("CreditNote"), "CreditNote");
    assert.equal(supplierSettlementKey("Unknown"), "RefundToAccount");
  });

  it("parses non-negative manual refund amounts", () => {
    assert.equal(nonNegativeAmount("0"), 0);
    assert.equal(nonNegativeAmount("1500.5"), 1500.5);
    assert.equal(nonNegativeAmount("-10"), null);
    assert.equal(nonNegativeAmount("12.345"), null);
    assert.equal(nonNegativeAmount(""), null);
  });
});
