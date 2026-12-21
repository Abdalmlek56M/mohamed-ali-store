import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compatibilityStatus, nextEmptySlot, partCeiling, pieceCount, powerTone, shouldHideMobileBuildBar, slotSeverities, sortOptionGroups } from "./builder-view-rules.ts";

const issue = (level: string, slot: string, otherSlot: string | null = null, code = "SpecMismatch") => ({ level, code, slot, otherSlot, specKey: null });
const slots = [{ slot: "CPU" }, { slot: "BOARD" }, { slot: "RAM" }];

describe("builder view rules", () => {
  it("picks the first slot that is still empty, in the API's order", () => {
    assert.equal(nextEmptySlot(slots, []), "CPU");
    assert.equal(nextEmptySlot(slots, ["CPU", "RAM"]), "BOARD");
    assert.equal(nextEmptySlot(slots, ["RAM", "BOARD", "CPU"]), null);
  });

  it("limits a part by the room in its slot and by the stock", () => {
    const ram = { slot: "RAM", quantity: 2, item: { code: "MA-1", available: 10 } };
    assert.equal(partCeiling(ram, [ram]), 4);
    assert.equal(partCeiling({ ...ram, item: { code: "MA-1", available: 3 } }, [ram]), 3);
    const drive = { slot: "SSD", quantity: 1, item: { code: "MA-2", available: 5 } };
    assert.equal(partCeiling(drive, [drive, { quantity: 1, item: { code: "MA-3" } }]), 2);
    assert.equal(partCeiling({ ...ram, item: { code: "MA-1", available: 0 } }, [ram]), 1);
  });

  it("marks both slots of a clash and lets a conflict win over a notice", () => {
    const marks = slotSeverities([issue("Warning", "CPU", "BOARD"), issue("Conflict", "BOARD", "RAM"), issue("Warning", "RAM")]);
    assert.deepEqual([...marks.entries()].sort(), [["BOARD", "conflict"], ["CPU", "warning"], ["RAM", "conflict"]]);
  });

  it("includes power issues in the overall badge but leaves per-slot detail to the meter", () => {
    assert.equal(slotSeverities([issue("Warning", "PSU", null, "PowerNearCapacity")]).size, 0);
    assert.equal(compatibilityStatus({ parts: [{}], issues: [issue("Warning", "PSU", null, "PowerNearCapacity")] }), "warning");
    assert.equal(compatibilityStatus({ parts: [{}], issues: [issue("Conflict", "PSU", null, "PowerOverCapacity")] }), "conflict");
  });

  it("reads the compatibility status of a build", () => {
    assert.equal(compatibilityStatus({ parts: [], issues: [] }), "none");
    assert.equal(compatibilityStatus({ parts: [{}], issues: [] }), "ok");
    assert.equal(compatibilityStatus({ parts: [{}], issues: [issue("Warning", "CPU")] }), "warning");
    assert.equal(compatibilityStatus({ parts: [{}], issues: [issue("Warning", "CPU"), issue("Conflict", "RAM")] }), "conflict");
  });

  it("colours the power bar by state", () => {
    assert.deepEqual((["ok", "near", "over", "noSupply", "unknown"] as const).map(powerTone), ["success", "warning", "danger", "warning", "brand"]);
  });

  it("counts pieces, not models", () => {
    assert.equal(pieceCount([{ quantity: 2 }, { quantity: 1 }]), 3);
  });

  it("sorts option groups by price while keeping selected and compatible groups first", () => {
    const selected = { id: "sel", new: { price: 9000, selected: true, block: null }, used: null };
    const cheap = { id: "cheap", new: null, used: { price: 3000, selected: false, block: null } };
    const pricey = { id: "pricey", new: { price: 7000, selected: false, block: null }, used: null };
    const blocked = { id: "blocked", new: null, used: { price: 1000, selected: false, block: "incompatible" } };
    const input = [pricey, blocked, cheap, selected];
    assert.deepEqual(sortOptionGroups(input, "priceAsc").map((g) => g.id), ["sel", "cheap", "pricey", "blocked"]);
    assert.deepEqual(sortOptionGroups(input, "priceDesc").map((g) => g.id), ["sel", "pricey", "cheap", "blocked"]);
  });

  it("keeps the mobile/tablet build bar visible when the footer peeks at scrollY=0 and hides it once scrolled into the footer", () => {
    assert.equal(shouldHideMobileBuildBar(true, 0, 966, 1024), false);
    assert.equal(shouldHideMobileBuildBar(true, 30, 880, 1024), false);
    assert.equal(shouldHideMobileBuildBar(true, 200, 950, 1024), false);
    assert.equal(shouldHideMobileBuildBar(true, 400, 566, 1024), true);
    assert.equal(shouldHideMobileBuildBar(false, 400, 566, 1024), false);
  });
});
