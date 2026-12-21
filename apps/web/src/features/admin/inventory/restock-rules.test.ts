import { test } from "node:test";
import assert from "node:assert/strict";
import { editBatch, emptyBatch } from "./restock-rules.ts";

test("pasting spreadsheet rows preserves order and counts while scanning", () => {
  const first = editBatch(emptyBatch, { type: "add", raw: "SN1\r\nSN٢\tSN3\n" });
  assert.deepEqual(first, { serials: ["SN1", "SN2", "SN3"], quantity: "3", warning: null });
  const next = editBatch(first, { type: "add", raw: "SN4" });
  assert.equal(next.quantity, "4");
  assert.equal(editBatch(next, { type: "remove", index: 2 }).quantity, "4");
  const explicit = editBatch(emptyBatch, { type: "quantity", value: "10" });
  assert.equal(editBatch(explicit, { type: "add", raw: "SN1" }).quantity, "10");
});

test("an invalid or duplicate row refuses the entire paste without damaging earlier serials", () => {
  const start = editBatch(emptyBatch, { type: "add", raw: "SN1" });
  for (const raw of ["SN2\nsn1", "SN2\nsn2", "SN2\n" + "a".repeat(65), "SN2\nx\u0000y"]) {
    const result = editBatch(start, { type: "add", raw });
    assert.equal(result.warning?.position, 2);
    assert.deepEqual(result.serials, ["SN1"]);
  }
});

test("a manual count stays fixed even after the last expected scan and an extra scan", () => {
  const fixed = editBatch(emptyBatch, { type: "quantity", value: "2" });
  const full = editBatch(fixed, { type: "add", raw: "AX1\nAX2" });
  const extra = editBatch(full, { type: "add", raw: "AX3" });
  assert.equal(extra.quantity, "2");
  assert.equal(extra.serials.length, 3);
  assert.equal(editBatch(extra, { type: "remove", index: 2 }).quantity, "2");
  const auto = editBatch(full, { type: "quantity", value: "" });
  assert.equal(editBatch(auto, { type: "add", raw: "AX3" }).quantity, "3");
});

test("changing the count does not silently accept a rejected paste", () => {
  const rejected = editBatch(emptyBatch, { type: "add", raw: "AA1\naa1" });
  const changed = editBatch(rejected, { type: "quantity", value: "4" });
  assert.equal(changed.warning?.key, "duplicate");
  assert.equal(editBatch(changed, { type: "dismiss" }).warning, null);
  assert.equal(editBatch(changed, { type: "add", raw: "AA1\nAA2" }).warning, null);
});

test("the 1000-piece limit is enforced before submission", () => {
  const raw = Array.from({ length: 1000 }, (_, n) => "SN" + n).join("\n");
  const full = editBatch(emptyBatch, { type: "add", raw });
  assert.equal(full.serials.length, 1000);
  assert.equal(editBatch(full, { type: "add", raw: "last" }).warning?.key, "batchLimit");
});
