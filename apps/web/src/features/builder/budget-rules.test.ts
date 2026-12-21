import assert from "node:assert/strict";
import { it } from "node:test";
import { budgetBalance } from "./builder-view-rules.ts";

it("compares a local EGP budget in either script and ignores incomplete input", () => {
  assert.equal(budgetBalance("٥٠٬٠٠٠", 48230), 1770);
  assert.equal(budgetBalance("48,229.90", 48230), -0.1);
  for (const input of ["", "0", "12,34", "1e4", "-5"]) assert.equal(budgetBalance(input, 100), null);
});
