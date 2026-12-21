import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { owedOnlyFilter, supplierKindKey, settlementTotals } from "./supplier-rules.ts";

describe("supplier-rules", () => {
  it("recognises known seller kinds and rejects unknown ones", () => {
    assert.equal(supplierKindKey("Person"), "Person");
    assert.equal(supplierKindKey("Trader"), "Trader");
    assert.equal(supplierKindKey("Company"), "Company");
    assert.equal(supplierKindKey("Unknown"), null);
  });

  it("parses owed filter flags", () => {
    assert.equal(owedOnlyFilter("1"), true);
    assert.equal(owedOnlyFilter("true"), true);
    assert.equal(owedOnlyFilter(""), false);
    assert.equal(owedOnlyFilter("0"), false);
  });
});

describe("supplier settlement totals", () => {
  const totals = { refundToAccountTotal: 0, deductFromOwedTotal: null, creditNoteTotal: 5720.08 };
  it("retains actual zero amounts and hides unavailable amounts", () => {
    assert.deepEqual(settlementTotals(totals, ""), [["RefundToAccount", 0], ["CreditNote", 5720.08]]);
  });
  it("shows only the settlement requested without deriving a balance from page rows", () => {
    assert.deepEqual(settlementTotals(totals, "CreditNote"), [["CreditNote", 5720.08]]);
    assert.deepEqual(settlementTotals(totals, "DeductFromOwed"), []);
  });
});
