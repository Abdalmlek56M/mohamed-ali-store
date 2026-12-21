import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import {
  amountInput, canManageCommissions, canPayCommission, canRecoverCommission, canReviewResaleAgreement, commissionTerms,
  commissionUnitLabel, costBasis, hasRecoverableCommission, isInspectedResale, pendingLines, searchText
} from "./commission-rules.ts";

describe("direct item commissions", () => {
  it("only offers a new agreement for an inspected customer unit that went back to stock", () => {
    const row = { status: "Inspected", orderId: "o", unitId: "u", itemCode: "GPU", inspectionCondition: "New" };
    assert.equal(isInspectedResale(row), true);
    assert.equal(isInspectedResale({ ...row, inspectionCondition: "Used" }), true);
    for (const change of [{ status: "Rejected" }, { status: "PendingInspection" }, { isManual: true },
      { orderId: null }, { unitId: null }, { itemCode: "" }, { inspectionCondition: "Scrap" },
      { inspectionCondition: "unknown" }, { inspectionCondition: null }]) {
      assert.equal(isInspectedResale({ ...row, ...change }), false);
    }
  });
  it("requires visibility of both inventory and commissions plus agreement management", () => {
    const allowed = (...permissions: string[]) => canReviewResaleAgreement(key => permissions.includes(key));
    for (const view of ["Purchasing.View", "Finance.ViewReports"]) {
      for (const manage of ["Purchasing.PostBill", "Finance.ManageExpenses"]) {
        assert.equal(allowed("Inventory.View", view, manage), true);
        assert.equal(allowed(view, manage), false);
        assert.equal(allowed("Inventory.View", manage), false);
        assert.equal(allowed("Inventory.View", view, "Finance.Disburse"), false);
      }
    }
  });
  it("distinguishes units of the same product in a statement even when only the unit reference is available", () => {
    assert.equal(commissionUnitLabel("unit-aabbccdd", "GPU"), "GPU · AABBCCDD");
    assert.notEqual(commissionUnitLabel("unit-aabbccdd", "GPU"), commissionUnitLabel("unit-bbccddee", "GPU"));
    assert.equal(commissionUnitLabel("unit-aabbccdd", null), "AABBCCDD");
  });

  it("keeps fixed amounts and percentages mutually exclusive", () => {
    assert.deepEqual(commissionTerms("SaleFixedAmount", "125.50"), { fixedAmount: 125.5, ratePercent: null });
    for (const basis of ["PurchaseNetPercent", "PurchaseProfitPercent", "SaleNetPercent"] as const) {
      assert.deepEqual(commissionTerms(basis, "100"), { ratePercent: 100, fixedAmount: null });
      assert.equal(commissionTerms(basis, "100.01"), null);
      assert.deepEqual(commissionTerms(basis, "0.01"), { ratePercent: 0.01, fixedAmount: null });
    }
  });
  it("rejects non-positive, malformed and over-precise terms", () => {
    for (const amount of ["", "0", "-2", "1e2", "0.004", "1,2", "+5", "NaN", "1.", "999999999999999999999"]) {
      assert.equal(commissionTerms("SaleFixedAmount", amount), null);
      assert.equal(commissionTerms("PurchaseNetPercent", amount), null);
    }
  });
  it("does not disclose purchase or profit terms as sale terms", () => {
    assert.equal(costBasis("PurchaseProfitPercent"), true);
    assert.equal(costBasis("PurchaseNetPercent"), true);
    assert.equal(costBasis("SaleFixedAmount"), false);
    assert.equal(costBasis("SaleNetPercent"), false);
  });
  it("separates management, payment and read-only roles", () => {
    for (const permission of ["Finance.ViewReports", "Purchasing.View", "Finance.Disburse"]) {
      assert.equal(canManageCommissions(value => value === permission), false);
    }
    for (const permission of ["Purchasing.PostBill", "Finance.ManageExpenses"]) {
      assert.equal(canManageCommissions(value => value === permission), true);
    }
  });
  it("only enables payment for a full unfiltered statement and an outstanding amount", () => {
    assert.equal(canPayCommission(true, false, true, 0.01), true);
    assert.equal(canPayCommission(true, false, false, 100), false);
    assert.equal(canPayCommission(true, true, true, 100), false);
    assert.equal(canPayCommission(false, false, true, 100), false);
    assert.equal(canPayCommission(true, false, true, 0), false);
  });
  it("requires commission visibility, payment verification and vault visibility for recovery", () => {
    const allowed = (...permissions: string[]) => canRecoverCommission(key => permissions.includes(key));
    for (const view of ["Purchasing.View", "Finance.ViewReports"]) {
      assert.equal(allowed(view, "Finance.VerifyPayment", "Finance.ViewVaults"), true);
      assert.equal(allowed(view, "Finance.Disburse", "Finance.ViewVaults"), false);
      assert.equal(allowed(view, "Finance.VerifyPayment"), false);
      assert.equal(allowed(view, "Finance.ViewVaults"), false);
    }
    assert.equal(allowed("Finance.VerifyPayment", "Finance.ViewVaults"), false);
  });
  it("offers new recoveries only on a reversal with a positive remaining amount", () => {
    assert.equal(hasRecoverableCommission({ entryType: "Reversal", recoverableAmount: 0.01 }), true);
    assert.equal(hasRecoverableCommission({ entryType: "Reversal", recoverableAmount: 0 }), false);
    assert.equal(hasRecoverableCommission({ entryType: "Reversal", recoverableAmount: -1 }), false);
    assert.equal(hasRecoverableCommission({ entryType: "Accrual", recoverableAmount: 10 }), false);
  });
  it("never suggests a completed line just because original quantity was positive", () => {
    const open = { quantity: 5, remainingQuantity: 3 };
    assert.deepEqual(pendingLines([{ quantity: 5, remainingQuantity: 0 }, open]), [open]);
  });
  it("normalizes Arabic decimals without deleting invalid characters from payment input", () => {
    assert.equal(amountInput("١۹٫۹٠"), "19.90");
    assert.equal(amountInput("1e2"), "1e2");
    assert.equal(amountInput("100-"), "100-");
  });
  it("matches Eastern and Western numbers and preserves Arabic names", () => {
    assert.equal(searchText("  هاني ٠١٢۳۴ "), "هاني 01234");
    assert.equal(searchText(" Ali QA  "), "ali qa");
  });
});
