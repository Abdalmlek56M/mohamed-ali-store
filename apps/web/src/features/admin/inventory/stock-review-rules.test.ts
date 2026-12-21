import assert from "node:assert/strict";
import { it } from "node:test";
import { relistPrice } from "./stock-review-rules.ts";

it("accepts positive selling prices with decimals from a Latin or Arabic keyboard", () => {
  assert.equal(relistPrice("12.34"), 12.34);
  assert.equal(relistPrice(" ١٢٫٣٤ "), 12.34);
  assert.equal(relistPrice("00012.30"), 12.3);
  assert.equal(relistPrice("0.01"), 0.01);
});

it("rejects invalid amounts and prices that would change in JSON", () => {
  for (const input of ["", "0", "-12", "6.666", "12LE", "1e4", "1 234", "10000000000000000", "9999999999999999.99"]) {
    assert.equal(relistPrice(input), null, input);
  }
});
