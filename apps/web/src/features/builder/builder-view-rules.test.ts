import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compatibilityStatus, nextEmptySlot, partCeiling, pieceCount, powerTone, slotSeverities } from "./builder-view-rules.ts";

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

  it("leaves power problems to the power bar", () => {
    assert.equal(slotSeverities([issue("Warning", "PSU", null, "PowerNearCapacity")]).size, 0);
    assert.equal(compatibilityStatus({ parts: [{}], issues: [issue("Warning", "PSU", null, "PowerOverCapacity")] }), "ok");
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
});
