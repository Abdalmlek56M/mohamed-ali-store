import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMPTY_EVALUATION, gpuSupplyReference, powerAdvice, type Evaluation } from "./builder-summary.ts";
import { buildStatus, powerMessage } from "./builder-view-rules.ts";
import { lowestEligibleOption, nextBuildStep, suggestOption } from "./suggestion-rules.ts";
import type { Choice, OptionGroup } from "./option-groups.ts";

const slots = ["CPU", "BOARD", "RAM", "PSU"].map((slot) => ({ slot }));
const stock = new Map([["a", 1], ["b", 3]]);
const part = (slot: string, quantity = 1, isAvailable = true) => ({
  slot, quantity, isAvailable, item: { code: slot, prices: { alone: 120, inBuild: 95 }, specs: {} }
}) as Evaluation["parts"][number];
const group = (code: string, price: number, power = "", overrides: Partial<Choice> = {}): OptionGroup => ({
  key: code, modelName: code, thumbnailStorageKey: null, specs: { power_w: power }, used: null,
  new: { code, price, condition: "New", warrantyLabel: null, block: null, selected: false, issues: [], ...overrides }
});
const issue = { slot: "BOARD", level: "Conflict", otherSlot: "CPU", specKey: null, code: "SpecMismatch" };

describe("builder guidance", () => {
  it("starts in catalogue order, then repairs unavailable parts before conflicts or power", () => {
    assert.deepEqual(nextBuildStep(slots, EMPTY_EVALUATION), { slot: "CPU", repair: false });
    const build = { ...EMPTY_EVALUATION, parts: [part("BOARD"), part("PSU")], powerEstimateWatts: 450, psuCapacityWatts: 500 };
    assert.deepEqual(nextBuildStep(slots, build), { slot: "PSU", repair: true });
    assert.equal(nextBuildStep(slots, { ...build, issues: [issue] }).slot, "BOARD");
    assert.equal(nextBuildStep(slots, { ...build, issues: [issue], parts: [...build.parts, part("RAM", 2, false)] }).slot, "RAM");
  });
  it("reprices the existing CPU and compares Arabic budgets to the last piastre", () => {
    const build = { ...EMPTY_EVALUATION, parts: [part("CPU")] };
    const board = [group("a", 105.05)];
    assert.deepEqual(suggestOption("BOARD", board, stock, build, "٢٠٠٫٠٥"), { code: "a", total: 200.05, balance: 0 });
    assert.equal(suggestOption("BOARD", board, stock, build, "200.04"), null);
    assert.deepEqual(lowestEligibleOption("BOARD", board, stock, build, "200.04"), { code: "a", total: 200.05, balance: -0.01 });
  });
  it("keeps RAM quantity and skips a cheaper single stick", () => {
    const build = { ...EMPTY_EVALUATION, parts: [part("RAM", 2)] };
    assert.deepEqual(suggestOption("RAM", [group("a", 20), group("b", 30)], stock, build, "100"),
      { code: "b", total: 60, balance: 40 });
  });
  it("adds one drive to existing storage", () => {
    const build = { ...EMPTY_EVALUATION, parts: [part("SSD", 2)] };
    assert.equal(suggestOption("SSD", [group("a", 50)], stock, build, "")?.total, 290);
  });
  it("skips ambiguous or insufficient PSU capacity even when replacing a healthy unit", () => {
    const build = { ...EMPTY_EVALUATION, parts: [part("PSU")], powerEstimateWatts: 400, psuCapacityWatts: 750 };
    for (const spec of ["450", "650/750", ""]) {
      assert.equal(suggestOption("PSU", [group("a", 10, spec), group("b", 45, "500 W")], stock, build, "")?.code, "b");
    }
    assert.equal(suggestOption("PSU", [group("b", 45, "500 W")], stock, EMPTY_EVALUATION, ""), null);
  });
  it("keeps GPU and PSU recommendations consistent in both selection orders", () => {
    const gpu = part("GPU");
    gpu.item.modelName = "Radeon RX 7800 XT 16GB";
    const build = { ...EMPTY_EVALUATION, parts: [gpu, part("PSU")], powerEstimateWatts: 340, psuCapacityWatts: 650 };
    assert.equal(buildStatus(build), "warning");
    assert.equal(nextBuildStep(slots, build).slot, "PSU");
    const options = [group("a", 10, "650"), group("b", 40, "700")];
    assert.equal(suggestOption("PSU", options, stock, build, "")?.code, "b");
    const card = { ...group("a", 10), modelName: gpu.item.modelName };
    assert.equal(suggestOption("GPU", [card], stock, build, ""), null);
    assert.equal(suggestOption("GPU", [card], stock, { ...build, psuCapacityWatts: 700 }, "")?.code, "a");
    gpu.item.specs = { recommended_psu_w: "750 W" };
    assert.equal(suggestOption("PSU", options, stock, build, ""), null);
  });
  it("does not substitute a generic GPU rating for conflicting catalogue values in either selection order", () => {
    const gpu = part("GPU");
    gpu.item.modelName = "RTX 4070";
    gpu.item.specs = { recommended_psu_w: "650/750" };
    const build = { ...EMPTY_EVALUATION, parts: [gpu, part("PSU")], psuCapacityWatts: 650, powerEstimateWatts: 350 };
    assert.equal(gpuSupplyReference(gpu.item), null);
    assert.equal(buildStatus(build), "warning");
    assert.equal(powerAdvice(build).state, "unverified");
    assert.equal(powerAdvice({ ...build, powerEstimateWatts: null }).state, "unverified");
    assert.equal(powerMessage("unverified", true), "loadOnly");
    assert.equal(powerMessage("near", true), "nearLoad");
    assert.equal(powerMessage("over", true), "overLoad");
    assert.equal(powerMessage("over", false), "over");
    assert.equal(powerAdvice({ ...build, powerEstimateWatts: 680 }).state, "over");
    assert.equal(suggestOption("PSU", [group("a", 50, "700")], stock, build, ""), null);
    const card = { ...group("a", 50), modelName: gpu.item.modelName, specs: { recommended_psu_w: "650/750" } };
    assert.equal(suggestOption("GPU", [card], stock, build, ""), null);
    assert.equal(gpuSupplyReference({ ...gpu.item, specs: { recommended_psu_w: " " } }), 650);
  });
  it("distinguishes missing output from an empty slot and keeps the replacement within budget", () => {
    const build = { ...EMPTY_EVALUATION, parts: [part("CPU"), { ...part("PSU"), unitPrice: 20 }], powerEstimateWatts: 400 };
    assert.equal(powerAdvice(build).state, "missingCapacity");
    assert.equal(buildStatus(build), "warning");
    assert.deepEqual(nextBuildStep(slots, build), { slot: "PSU", repair: true });
    const supplies = [group("a", 30, "450"), group("b", 50, "500 W")];
    assert.deepEqual(suggestOption("PSU", supplies, stock, build, "١٧٠"), { code: "b", total: 170, balance: 0 });
    assert.equal(suggestOption("PSU", supplies, stock, build, "169.99"), null);
    assert.equal(suggestOption("PSU", supplies, stock, { ...build, powerEstimateWatts: null }, ""), null);
  });
  it("does not recommend a supply from a load estimate alone for an unknown GPU", () => {
    const gpu = part("GPU");
    gpu.item.modelName = "Unknown";
    const build = { ...EMPTY_EVALUATION, parts: [gpu], powerEstimateWatts: 270 };
    assert.equal(suggestOption("PSU", [group("a", 10, "550")], stock, build, ""), null);
  });
  it("does not label a pricier replacement or an invalid budget as a bargain", () => {
    const current = { ...part("CPU"), unitPrice: 100 };
    const build = { ...EMPTY_EVALUATION, parts: [current] };
    assert.equal(suggestOption("CPU", [group("a", 110)], stock, build, ""), null);
    assert.equal(suggestOption("CPU", [group("a", 90)], stock, build, "12,34"), null);
    assert.equal(suggestOption("CPU", [group("a", 90)], stock, build, "100")?.balance, 10);
    assert.equal(suggestOption("CPU", [group("a", 110)], stock, { ...build, issues: [issue] }, "")?.code, "a");
  });
  it("avoids stale, blocked, selected and warned offers", () => {
    for (const overrides of [{ selected: true }, { block: "full" as const }, { issues: [{ ...issue, level: "Warning" }] }]) {
      assert.equal(suggestOption("CPU", [group("a", 1, "", overrides)], stock, EMPTY_EVALUATION, ""), null);
    }
    assert.equal(suggestOption("CPU", [group("a", 1)], stock, { ...EMPTY_EVALUATION, missingCodes: ["x"] }, ""), null);
  });
});

it("keeps an existing offer in the projected budget when adding the board", () => {
  const cpu = part("CPU");
  cpu.item.offerPrice = 75;
  const build = { ...EMPTY_EVALUATION, parts: [cpu] };
  assert.deepEqual(suggestOption("BOARD", [group("a", 50)], stock, build, "125"), { code: "a", total: 125, balance: 0 });
});
