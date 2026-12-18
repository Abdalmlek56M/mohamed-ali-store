import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildVisualMapModel,
  extractSlotShortBadge,
  formatBuilderSpecValue,
  resolveBuilderSpecLabel
} from "./build-visual-map-rules.ts";
import type { Evaluation } from "./builder-summary.ts";
import type { SlotInfo } from "./SlotList.tsx";

const SLOTS: SlotInfo[] = [
  { slot: "CPU", name: "Processor" },
  { slot: "BOARD", name: "Motherboard" },
  { slot: "RAM", name: "Memory" },
  { slot: "GPU", name: "Graphics card" },
  { slot: "SSD", name: "Storage" },
  { slot: "PSU", name: "Power supply" },
  { slot: "COOL", name: "Cooling" },
  { slot: "CASE", name: "Case" },
  { slot: "FAN", name: "Fan" }
];

function makePart(slot: string, code: string, modelName: string, specs: Record<string, string>, quantity = 1): Evaluation["parts"][number] {
  return {
    slot,
    quantity,
    unitPrice: 1000,
    lineTotal: 1000 * quantity,
    isAvailable: true,
    item: {
      stockItemId: "00000000-0000-0000-0000-000000000001",
      code,
      modelName,
      condition: "New",
      categoryId: null,
      warrantyLabel: null,
      prices: { alone: 1000, withBoard: 950, inBuild: 900 },
      available: 5,
      thumbnailStorageKey: `${code}-thumb`,
      specs
    }
  };
}

describe("formatBuilderSpecValue & resolveBuilderSpecLabel", () => {
  it("adds proper hardware units for base category spec keys", () => {
    assert.equal(formatBuilderSpecValue("power_w", "65"), "65 W");
    assert.equal(formatBuilderSpecValue("vram", "12"), "12 GB");
    assert.equal(formatBuilderSpecValue("capacity", "16"), "16 GB");
    assert.equal(formatBuilderSpecValue("speed", "3200"), "3200 MHz");
    assert.equal(formatBuilderSpecValue("base_clock", "3.6"), "3.6 GHz");
    assert.equal(formatBuilderSpecValue("length", "310"), "310 mm");
    assert.equal(formatBuilderSpecValue("socket", "AM5"), "AM5");
  });

  it("never leaves raw snake_case keys when specNames misses a key", () => {
    assert.equal(resolveBuilderSpecLabel("power_connectors", {}, "en"), "Power connectors");
    assert.equal(resolveBuilderSpecLabel("power_connectors", {}, "ar"), "وصلات الطاقة");
    assert.equal(resolveBuilderSpecLabel("socket", { socket: "Socket Type" }, "en"), "Socket Type");
  });
});

describe("extractSlotShortBadge", () => {
  it("extracts concise unitized badges per slot", () => {
    assert.equal(extractSlotShortBadge("CPU", [makePart("CPU", "C1", "Ryzen 5 7600", { socket: "AM5", power_w: "65" })]), "AM5");
    assert.equal(
      extractSlotShortBadge("BOARD", [makePart("BOARD", "B1", "B650M", { socket: "AM5", memory_type: "DDR5" })]),
      "AM5 · DDR5"
    );
    assert.equal(extractSlotShortBadge("RAM", [makePart("RAM", "R1", "Vengeance", { capacity: "16" }, 2)]), "32 GB");
    assert.equal(extractSlotShortBadge("GPU", [makePart("GPU", "G1", "RTX 4070", { vram: "12" })]), "12 GB");
    assert.equal(
      extractSlotShortBadge("SSD", [
        makePart("SSD", "S1", "NVMe 1", { capacity: "1000" }),
        makePart("SSD", "S2", "NVMe 2", { capacity: "1000" })
      ]),
      "2 TB"
    );
    assert.equal(extractSlotShortBadge("PSU", [makePart("PSU", "P1", "RM650", { power_w: "650" })]), "650 W");
    assert.equal(extractSlotShortBadge("FAN", [makePart("FAN", "F1", "P12", { fan_size: "120" }, 3)]), "×3");
    assert.equal(extractSlotShortBadge("CPU", []), null);
  });
});

describe("buildVisualMapModel", () => {
  it("places BOARD as central hub and connects active edges when endpoints are picked", () => {
    const evaluation: Pick<Evaluation, "parts" | "issues" | "powerEstimateWatts" | "psuCapacityWatts"> = {
      parts: [
        makePart("CPU", "C1", "Ryzen 5 7600", { socket: "AM5" }),
        makePart("BOARD", "B1", "B650", { socket: "AM5", memory_type: "DDR5" }),
        makePart("PSU", "P1", "RM750", { power_w: "750" })
      ],
      issues: [],
      powerEstimateWatts: 320,
      psuCapacityWatts: 750
    };

    const model = buildVisualMapModel({ slots: SLOTS, evaluation, openSlot: "GPU" });
    assert.equal(model.hub?.slot, "BOARD");
    assert.equal(model.filledCount, 3);
    assert.equal(model.totalCount, 9);
    assert.equal(model.status, "ok");

    const cpuNode = model.gridNodes.find((n) => n.slot === "CPU");
    const gpuNode = model.gridNodes.find((n) => n.slot === "GPU");
    assert.equal(cpuNode?.status, "picked");
    assert.equal(cpuNode?.shortBadge, "AM5");
    assert.equal(gpuNode?.status, "empty");
    assert.equal(gpuNode?.active, true);

    const cpuToBoard = model.edges.find((e) => e.id === "CPU->BOARD");
    const psuToBoard = model.edges.find((e) => e.id === "PSU->BOARD");
    const gpuToBoard = model.edges.find((e) => e.id === "GPU->BOARD");
    assert.equal(cpuToBoard?.state, "active");
    assert.equal(psuToBoard?.state, "active");
    assert.equal(psuToBoard?.isPowerRail, true);
    assert.equal(gpuToBoard?.state, "idle");
  });

  it("marks conflict and warning statuses from compatibility issues and PSU headroom", () => {
    const evaluation: Pick<Evaluation, "parts" | "issues" | "powerEstimateWatts" | "psuCapacityWatts"> = {
      parts: [
        makePart("CPU", "C1", "Ryzen 5 5600", { socket: "AM4" }),
        makePart("BOARD", "B1", "B650", { socket: "AM5" }),
        makePart("PSU", "P1", "450W", { power_w: "450" })
      ],
      issues: [{ level: "Conflict", code: "SPEC_MISMATCH", slot: "CPU", otherSlot: "BOARD", specKey: "socket" }],
      powerEstimateWatts: 480,
      psuCapacityWatts: 450
    };

    const model = buildVisualMapModel({ slots: SLOTS, evaluation, openSlot: null });
    assert.equal(model.status, "conflict");
    assert.equal(model.gridNodes.find((n) => n.slot === "CPU")?.status, "conflict");
    assert.equal(model.gridNodes.find((n) => n.slot === "BOARD")?.status, "conflict");
    assert.equal(model.gridNodes.find((n) => n.slot === "PSU")?.status, "conflict");
    assert.equal(model.edges.find((e) => e.id === "CPU->BOARD")?.state, "conflict");
  });
});
