import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { owedOnlyFilter, supplierKindKey } from "./supplier-rules.ts";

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
