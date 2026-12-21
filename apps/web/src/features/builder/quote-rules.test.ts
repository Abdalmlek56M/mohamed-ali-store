import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteMatchesCheck, savedPartsForQuote } from "./quote-rules.ts";

const ram = { code: "MA-1", quantity: 2, unitPrice: 1200, lineTotal: 2400 };
const board = { code: "MA-2", quantity: 1, unitPrice: 3000, lineTotal: 3000 };
const requested = [ram, board];
const quote = { lines: [board, ram], total: 5400 };
const check = {
  total: 5400, canOrder: true, missingCodes: [],
  parts: requested.map(row => ({ ...row, item: { code: row.code }, isAvailable: true }))
};

test("quote compares codes, quantity, effective prices and totals independently of row order", () => {
  assert.equal(quoteMatchesCheck(requested, quote, check), true);
  assert.equal(quoteMatchesCheck(requested, { ...quote, total: 5399.99 }, check), false);
  assert.equal(quoteMatchesCheck(requested, { ...quote, lines: [ram, ram] }, check), false);
  assert.equal(quoteMatchesCheck([board, { ...ram, quantity: 1 }], quote, check), false);
});

test("a matching total cannot conceal a price change or a missing part", () => {
  const changed = [{ ...ram, unitPrice: 900, lineTotal: 1800 }, { ...board, unitPrice: 3600, lineTotal: 3600 }];
  assert.equal(quoteMatchesCheck(requested, { ...quote, lines: changed }, check), false);
  assert.equal(quoteMatchesCheck(requested, quote, { ...check, canOrder: false }), false);
  assert.equal(quoteMatchesCheck(requested, quote, { ...check, missingCodes: [ram.code] }), false);
  assert.equal(quoteMatchesCheck(requested, quote, { ...check, parts: check.parts.map(p => ({ ...p, isAvailable: false })) }), false);
});

test("decimal totals compare in piastres", () => {
  const line = { code: "MA-3", quantity: 3, unitPrice: 0.1, lineTotal: 0.3 };
  assert.ok(quoteMatchesCheck([line], { lines: [line], total: 0.3 }, {
    ...check, total: 0.1 * 3, parts: [{ ...line, isAvailable: true, item: { code: line.code } }]
  }));
});

test("a saved build with a missing or unavailable part cannot quote its remaining parts", () => {
  const evaluation = {
    canOrder: true,
    missingCodes: [],
    parts: [{ item: { code: ram.code }, quantity: ram.quantity }]
  };
  assert.deepEqual(savedPartsForQuote(evaluation), [{ code: ram.code, quantity: ram.quantity }]);
  assert.equal(savedPartsForQuote({ ...evaluation, missingCodes: [board.code] }), null);
  assert.equal(savedPartsForQuote({ ...evaluation, canOrder: false }), null);
});
