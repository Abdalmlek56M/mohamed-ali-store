import assert from "node:assert/strict";
import { it } from "node:test";
import { validSerialReason, serialReview, serialState } from "./serial-review-rules.ts";
const units = [
  { unitId: "a", serialState: "Missing", serialNumber: null },
  { unitId: "b", serialState: "Missing", serialNumber: " " },
  { unitId: "c", serialState: "Redacted", serialNumber: null, hasSerial: true },
  { unitId: "d", serialState: "Present", serialNumber: "SER-1" }
];
it("collects exactly one trimmed reason per missing unit and excludes hidden, saved or obsolete entries", () => {
  const result = serialReview(units, { a: " none ", b: "box", c: "stale", d: "old" }, false, true);
  assert.deepEqual(result.exceptions, [{ unitId: "a", reason: "none" }, { unitId: "b", reason: "box" }]);
  assert.equal(result.complete, true);
  assert.equal(serialReview(units, { a: "none", b: "   " }, true, true).complete, false);
  assert.equal(serialReview([{ unitId: "x", hasSerial: false, missingSerialReason: "recorded" }], {}, false, true).complete, true);
});
it("allows untouched omissions only in warning mode, never partial edits or unsaved serials", () => {
  assert.equal(serialReview(units, {}, false, false).complete, true);
  assert.equal(serialReview(units, { a: "" }, false, false).complete, false);
  assert.equal(serialReview(units, {}, true, false, { b: "SN" }).complete, false);
  assert.equal(serialReview(units, { a: "x".repeat(500) }, true, false).complete, true);
  assert.equal(serialReview(units, { a: "x".repeat(501) }, true, false).complete, false);
  assert.equal(serialReview([], {}, true, false).complete, false);
});
it("never interprets a masked or unknown number as a missing serial", () => {
  assert.equal(serialState({ serialState: "Redacted", serialNumber: "bad payload" }, true), "Redacted");
  assert.equal(serialState({ serialNumber: null, hasSerial: true }, false), "Redacted");
  assert.equal(serialState({ serialNumber: null }, false), "Unknown");
  assert.equal(serialState({ serialNumber: "SN-1" }, false), "Redacted");
  assert.equal(serialState({ serialNumber: "SN-1" }, true), "Present");
  assert.equal(serialReview([{ unitId: "old", serialNumber: null }], {}, false, false).complete, false);
});

it("rejects hidden control characters without blocking Arabic, tabs or line breaks", () => {
  assert.equal(validSerialReason("بدون ملصق"), true);
  assert.equal(validSerialReason("one\tline\nmore"), true);
  for (const value of [" ", "a\u0000b", "x\u0085y", "x\u007fy"]) {
    assert.equal(validSerialReason(value), false);
    assert.equal(serialReview(units, { a: value }, true, false).complete, false);
  }
});
