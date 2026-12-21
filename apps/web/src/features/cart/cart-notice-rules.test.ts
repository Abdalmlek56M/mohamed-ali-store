import { test } from "node:test";
import assert from "node:assert/strict";
import { additionNotice, cartNotice } from "./cart-notice-rules.ts";

const code = "MA-0001";
const original = { code, quantity: 3, priceOption: "WithBoard" } as const;
const item = { code, modelName: "RAM", quantity: 1, priceChanged: false, reasons: [] as string[] };
const standalone = { ...item, priceChanged: true, reasons: ["WithBoardConditionLost"] };
test("local merging reports a capped addition even before rechecking stock", () => {
  const row = {
    ...original, kind: "Item", condition: "New", modelName: "RAM", thumbnailStorageKey: null, warrantyLabel: null,
    quantity: 2, maxQuantity: 3, unitPrice: 900
  } as const;
  assert.deepEqual(additionNotice([row, row], [{ ...row, quantity: 3 }])?.reductions, [
    { code, modelName: "RAM", original: 4, quantity: 3 }
  ]);
  assert.equal(additionNotice([row], [row]), null);
});

const review = { bundleConditionLost: false, withBoardConditionLost: false, lines: [item], removedLines: [] };

test("3 requested, 2 available and one board shows both changes once, even on the pre-repair response", () => {
  for (const reasons of [[], ["QuantityReduced"]]) {
    const notice = cartNotice([original], { ...review, withBoardConditionLost: true, lines: [{ ...item, reasons }, standalone] });
    assert.deepEqual(notice?.reductions, [{ code, modelName: "RAM", original: 3, quantity: 2 }]);
    assert.equal(notice?.boardLost, true);
  }
});

test("a new price option is not a quantity reduction and a quiet recheck raises no notice", () => {
  const split = cartNotice([original], { ...review, lines: [item, { ...standalone, quantity: 2 }] });
  assert.deepEqual(split?.reductions, []);
  assert.equal(split?.boardLost, true);
  assert.equal(cartNotice([{ ...original, quantity: 1 }], review), null);
});

test("aggregates all options for one model without borrowing units from a different model", () => {
  const notice = cartNotice([original, { ...original, quantity: 1, priceOption: "Alone" }, { ...original, code: "MA-2" }], {
    ...review, lines: [item, { ...standalone, reasons: ["QuantityReduced"] }, { ...item, code: "MA-2", quantity: 3 }]
  });
  assert.deepEqual(notice?.reductions, [{ code, modelName: "RAM", original: 4, quantity: 2 }]);
  assert.equal(notice?.boardLost, false);
});

test("board-only removal alone does not claim a stock shortage", () => {
  const notice = cartNotice([original], { ...review, withBoardConditionLost: true, removedLines: [{ code, reason: "RemovedWithBoardOnly" }] });
  assert.deepEqual(notice?.reductions, []);
  assert.equal(notice?.boardRemoved, true);
  assert.equal(notice?.boardLost, false);
});

test("an InBuild-only removal cannot imply a lost motherboard price from an aggregate flag", () => {
  const notice = cartNotice([{ ...original, priceOption: "InBuild" }], {
    ...review, withBoardConditionLost: true, lines: [], removedLines: [{ code, reason: "RemovedBundleOnly" }]
  });
  assert.equal(notice?.bundleRemoved, true);
  assert.equal(notice?.boardLost, false);
});
