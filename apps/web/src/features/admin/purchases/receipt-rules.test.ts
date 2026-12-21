import { it } from "node:test";
import assert from "node:assert/strict";
import { planReceipt } from "./receipt-rules.ts";

const source = [{ id: "a", remainingQuantity: 2 }, { id: "b", remainingQuantity: 1 }];
it("refuses an empty batch and never turns it into a full receipt", () => {
  assert.equal(planReceipt(source, {}).valid, false);
  assert.equal(planReceipt(source, { other: { quantity: "1", serials: "" } }).valid, false);
});
it("keeps the saved line ID and serials in order and omits untouched lines", () => {
  const plan = planReceipt(source, { a: { quantity: "2", serials: " unit-1 \r\nunit-2" } });
  assert.equal(plan.valid, true);
  assert.deepEqual(plan.lines, [{ purchaseLineId: "a", quantity: 2, serialNumbers: ["unit-1", "unit-2"] }]);
});
it("checks remaining stock, whole units and duplicate serials across rows", () => {
  for (const quantity of ["-1", "1.5", "3", "1e0", "0"]) assert.equal(planReceipt(source, { a: { quantity, serials: "" } }).valid, false);
  const a = { quantity: "1", serials: "One" };
  assert.equal(planReceipt(source, { a, b: { quantity: "1", serials: "one" } }).errors.get("b"), "duplicateSerial");
  assert.equal(planReceipt(source, { a: { ...a, serials: "a\nb" } }).valid, false);
});
