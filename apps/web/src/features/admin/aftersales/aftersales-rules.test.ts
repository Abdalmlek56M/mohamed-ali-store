import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  activeRefundAccounts,
  canExtend,
  canInspect,
  canInspectReturn,
  canRejectReturn,
  canVoid,
  endingSoon,
  extendMonths,
  inspectionConditionKey,
  nonNegativeAmount,
  refundAmount,
  returnCategoryKey,
  returnCategoryTone,
  returnStatusKey,
  supplierSettlementKey,
  warrantyStatusKey,
  warrantyTone
} from "./aftersales-rules.ts";

it("uses translated inspection labels without inventing a condition for old data", () => {
  assert.equal(inspectionConditionKey("New"), "New");
  assert.equal(inspectionConditionKey("Used"), "Used");
  assert.equal(inspectionConditionKey("Open Box"), "OpenBox");
  assert.equal(inspectionConditionKey("Scrap"), "Scrap");
  assert.equal(inspectionConditionKey("unknown"), null);
});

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
  it("requires both finance permissions to inspect a positive refund", () => {
    const waiting = { status: "PendingInspection", refundAmount: 100 };
    const sales = "Sales.ProcessReturn";
    const disburse = "Finance.Disburse";
    const seeVaults = "Finance.ViewVaults";
    const withPermissions = (...permissions: string[]) => (permission: string) => permissions.includes(permission);
    assert.equal(canInspectReturn(waiting, withPermissions(sales, disburse)), false);
    assert.equal(canInspectReturn(waiting, withPermissions(sales, seeVaults)), false);
    assert.equal(canInspectReturn(waiting, withPermissions(disburse, seeVaults)), false);
    assert.equal(canInspectReturn(waiting, withPermissions(sales, disburse, seeVaults)), true);
    assert.equal(canInspectReturn({ ...waiting, refundAmount: 0 }, withPermissions(sales)), true);
    assert.equal(canInspectReturn({ ...waiting, status: "Inspected" }, withPermissions(sales, disburse, seeVaults)), false);
  });

  it("offers only active refund accounts", () => {
    const cash = { id: "cash", isActive: true };
    const bank = { id: "bank", isActive: false };
    assert.deepEqual(activeRefundAccounts([cash, bank]), [cash]);
    assert.deepEqual(activeRefundAccounts([bank]), []);
  });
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
    assert.equal(canInspect({ status: "Unknown" }), false);
    assert.equal(returnStatusKey("x"), "PendingInspection");
  });

  it("keeps inspection available but requires explicit server approval to show rejection", () => {
    const waiting = { status: "PendingInspection" };
    assert.equal(canInspect(waiting), true);
    assert.equal(canRejectReturn(waiting), false);
    assert.equal(canRejectReturn({ ...waiting, canReject: false }), false);
    assert.equal(canRejectReturn({ ...waiting, canReject: true }), true);
    assert.equal(canRejectReturn({ status: "Inspected", canReject: true }), false);
    assert.equal(canRejectReturn({ status: "Unknown", canReject: true }), false);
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
    assert.equal(supplierSettlementKey("RefundToAccount"), "RefundToAccount");
    assert.equal(supplierSettlementKey("Unknown"), null);
  });

  it("parses non-negative manual refund amounts", () => {
    assert.equal(nonNegativeAmount("0"), 0);
    assert.equal(nonNegativeAmount("1500.5"), 1500.5);
    assert.equal(nonNegativeAmount("-10"), null);
    assert.equal(nonNegativeAmount("12.345"), null);
    assert.equal(nonNegativeAmount(""), null);
  });
});
