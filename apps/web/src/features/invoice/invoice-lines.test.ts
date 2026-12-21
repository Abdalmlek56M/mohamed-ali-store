import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { customerName, isVoid, pieceCount, shapeLines, totalsRows } from "./invoice-lines.ts";

const part = (code: string, extra: Partial<{ serialNumber: string; condition: string; warrantyLabel: string }> = {}) => ({
  code, name: code, condition: "New", serialNumber: null as string | null, warrantyLabel: null as string | null, warrantyEndsAtUtc: null,
  warrantyStatus: null as string | null, categoryId: null, category: "قسم", ...extra
});
const line = (code: string | null, parts: ReturnType<typeof part>[], quantity = 1, name = "n") => ({
  code, name, buildCode: null, quantity, unitPrice: 10, lineTotal: 10 * quantity, discount: 0, parts
});

describe("shapeLines", () => {
  it("prints a single item as one row with its facts", () => {
    const [row] = shapeLines([line("MA-1", [part("MA-1", { serialNumber: "S1", warrantyLabel: "3 شهور" })])]);
    assert.equal(row?.kind, "item");
    assert.ok(row && !("codes" in row));
    assert.deepEqual(row?.kind === "item" && row.serials, ["S1"]);
    assert.deepEqual(row?.kind === "item" && row.warranties, [{ label: "3 شهور", endsAtUtc: null, status: null }]);
  });
  it("keeps several units of one item on one row and lists their serials", () => {
    const [row] = shapeLines([line("MA-1", [part("MA-1", { serialNumber: "S1" }), part("MA-1", { serialNumber: "S2", condition: "Used" })], 2)]);
    assert.equal(row?.kind, "item");
    assert.deepEqual(row?.kind === "item" && row.serials, ["S1", "S2"]);
    assert.deepEqual(row?.kind === "item" && row.conditions, ["New", "Used"]);
    assert.equal(row?.quantity, 2);
  });
  it("groups a build's parts under its name, merging identical ones", () => {
    const rows = shapeLines([line("BLD-01", [part("MA-1"), part("MA-2", { serialNumber: "A" }), part("MA-2", { serialNumber: "B" })], 1, "تجميعة الألعاب (BLD-01)")]);
    const [build] = rows;
    assert.equal(build?.kind, "build");
    assert.equal(build?.kind === "build" && build.name, "تجميعة الألعاب");
    assert.deepEqual(build?.kind === "build" && build.parts.map((p) => p.quantity), [1, 2]);
    assert.equal(pieceCount(rows), 3);
  });
  it("keeps missing serial positions for repeated units, builds and legacy lines", () => {
    const parts = [part("MA-1"), part("MA-1", { serialNumber: " SN-2 " }), part("MA-1", { serialNumber: " " })];
    const [row, build] = shapeLines([line("MA-1", parts, 4), line("BLD-1", parts)]);
    assert.deepEqual(row?.kind === "item" && row.serials, [null, "SN-2", null, null]);
    assert.deepEqual(build?.kind === "build" && build.parts[0]?.serials, [null, "SN-2", null]);
  });
  it("does not print hidden serials or move later numbers on a mixed invoice", () => {
    const parts = [
      { ...part("MA-1", { serialNumber: "not for display" }), serialState: "Redacted" },
      { ...part("MA-1"), serialState: "Missing" },
      { ...part("MA-1", { serialNumber: "S3" }), serialState: "Present" }
    ];
    const [row] = shapeLines([line("MA-1", parts, 3)]);
    assert.ok(row?.kind === "item");
    assert.deepEqual(row.serials, [null, null, "S3"]);
    assert.deepEqual(row.redacted, [true, false, false]);
  });
  it("numbers the lines from 1", () => {
    assert.deepEqual(shapeLines([line("MA-1", [part("MA-1")]), line("MA-2", [part("MA-2")])]).map((row) => row.no), [1, 2]);
  });
});

describe("customerName", () => {
  it("drops the internal build code and what was around it", () => {
    assert.equal(customerName("BLD-01"), "");
    assert.equal(customerName("BLD-12 - جهاز المونتاج"), "جهاز المونتاج");
    assert.equal(customerName("Gaming PC [BLD-3]"), "Gaming PC");
    assert.equal(customerName("RTX 4060 Ti"), "RTX 4060 Ti");
  });
});

describe("isVoid / totalsRows", () => {
  it("reads the status and the optional money rows", () => {
    assert.equal(isVoid("Void"), true);
    assert.equal(isVoid("Valid"), false);
    assert.deepEqual(totalsRows({ discount: 0, refunded: 0, paid: 0, remaining: 0 }), { discount: false, refunded: false, payments: false });
    assert.deepEqual(totalsRows({ discount: 50, refunded: 10, paid: 100, remaining: 0 }), { discount: true, refunded: true, payments: true });
  });
});

it("preserves serials, gross amount and recorded offer without deducting it twice", () => {
  const item = line("A", [part("A", { serialNumber: "ONE" }), part("A", { serialNumber: "TWO" })], 2);
  const [row, legacy, build] = shapeLines([
    { ...item, discount: 5, originalUnitPrice: 10, offerUnitPrice: 8, offerTitleAr: "عرض قديم" },
    item,
    { ...line("B", [part("C")]), originalUnitPrice: 10, offerUnitPrice: 7 }
  ]);
  assert.ok(row?.kind === "item");
  assert.deepEqual(row.serials, ["ONE", "TWO"]);
  assert.equal(row.lineTotal, 20);
  assert.equal(row.offer?.offerUnitPrice, 8);
  assert.equal(row.offer?.offerTitleAr, "عرض قديم");
  assert.equal(legacy?.offer, null);
  assert.equal(build?.kind, "build");
  assert.equal(build?.offer?.offerUnitPrice, 7);
});

it("preserves issued names and matches void coverage to its serial even with identical terms", () => {
  const pair = ["Active", "Void"].map((warrantyStatus, i) => ({
    ...part("MA-1", { serialNumber: "S" + i, warrantyLabel: "12 months" }), name: "Issued RAM", warrantyStatus
  }));
  const [single, build] = shapeLines([line("MA-1", pair, 2, "Issued RAM"), line("BLD-01", pair)]);
  assert.ok(single?.kind === "item" && build?.kind === "build");
  assert.equal(single.name, "Issued RAM");
  assert.deepEqual(single.unitWarrantyStatuses, ["Active", "Void"]);
  assert.deepEqual(single.warranties.map(w => w.status), ["Active", "Void"]);
  assert.deepEqual(build.parts.map(p => p.serials), [["S0"], ["S1"]]);
});
