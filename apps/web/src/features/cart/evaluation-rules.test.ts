import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluationLines, needsReview, reviewedLines } from "./evaluation-rules.ts";

test("checkout compares the agreed net amount in cents and notices changed lines at equal total", () => {
  const view = { subtotal: 0.3, requiresCustomerConfirmation: false };
  assert.equal(needsReview(view, 0.1 + 0.2), false);
  assert.equal(needsReview(view, 0.31), true);
  assert.equal(needsReview({ ...view, requiresCustomerConfirmation: true }, 0.3), true);
});

test("loss of a board replaces the old option and price, including in the next request", () => {
  const row = {
    kind: "Item", code: "MA-0001", modelName: "CPU", priceOption: "Alone", previousPriceOption: "InBuild",
    condition: "New", unitPrice: 900, originalUnitPrice: 950, previousUnitPrice: 800, quantity: 1,
    requestedQuantity: 1, maxQuantity: 2, slug: null, warrantyLabel: null, thumbnailStorageKey: null,
    offerUnitPrice: 900, offerId: null, offerDiscountAmount: 50, offerEndsAtUtc: null, lineTotal: 900,
    offeredPriceOptions: ["Alone"], priceChanged: true, reasons: ["PriceChanged"]
  };
  assert.deepEqual(evaluationLines(reviewedLines([row, row])), [{
    code: row.code, quantity: 2, priceOption: "Alone", expectedPriceOption: "Alone", expectedUnitPrice: 900
  }]);
  const split = reviewedLines([
    { ...row, priceOption: "WithBoard", unitPrice: 800 },
    { ...row, quantity: 2, reasons: ["WithBoardConditionLost"] }
  ]);
  assert.deepEqual(split.map(line => [line.priceOption, line.quantity, line.unitPrice]), [["WithBoard", 1, 800], ["Alone", 2, 900]]);
  assert.throws(() => reviewedLines([{ ...row, priceOption: "unknown" }]));
  assert.deepEqual(reviewedLines([]), []);
});
