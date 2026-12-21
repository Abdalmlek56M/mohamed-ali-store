import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterCompatibleGroups, groupOptions } from "./option-groups.ts";

type Options = Parameters<typeof groupOptions>[0];

interface Spec {
  code: string;
  model?: string;
  condition?: string;
  alone?: number;
  inBuild?: number;
  available?: boolean;
  compatible?: boolean;
  thumb?: string | null;
}

const options = (specs: Spec[]): Options =>
  specs.map((spec) => ({
    item: {
      code: spec.code,
      modelName: spec.model ?? "RTX 4060",
      condition: spec.condition ?? "New",
      warrantyLabel: null,
      thumbnailStorageKey: spec.thumb ?? null,
      prices: { alone: spec.alone ?? 100, withBoard: 90, inBuild: spec.inBuild ?? 80 }
    },
    issues: [],
    isAvailable: spec.available ?? true,
    isCompatible: spec.compatible ?? true
  })) as unknown as Options;

describe("groupOptions", () => {
  it("puts new and used units of one model in one group, keyed case-insensitively", () => {
    const groups = groupOptions(options([{ code: "MA-1" }, { code: "MA-2", model: " rtx 4060 ", condition: "Used" }]), new Set(), false);
    assert.equal(groups.length, 1);
    assert.deepEqual([groups[0]?.new?.code, groups[0]?.used?.code], ["MA-1", "MA-2"]);
  });
  it("keeps first-appearance order and leaves a missing condition null", () => {
    const groups = groupOptions(options([{ code: "MA-1", model: "B" }, { code: "MA-2", model: "A" }]), new Set(), false);
    assert.deepEqual(groups.map((group) => group.modelName), ["B", "A"]);
    assert.equal(groups[0]?.used, null);
  });
  it("skips options with an unknown condition", () => {
    assert.deepEqual(groupOptions(options([{ code: "MA-1", condition: "Refurbished" }]), new Set(), false), []);
  });
  it("shows the in-build or the alone price", () => {
    const list = options([{ code: "MA-1", alone: 100, inBuild: 80 }]);
    assert.equal(groupOptions(list, new Set(), true)[0]?.new?.price, 80);
    assert.equal(groupOptions(list, new Set(), false)[0]?.new?.price, 100);
  });
  it("omits unselected unavailable options, keeps selected unavailable ones, and sorts compatible ahead of incompatible", () => {
    const list = options([
      { code: "MA-1", model: "Unavailable", available: false, compatible: false },
      { code: "MA-2", model: "Incompatible", compatible: false },
      { code: "MA-3", model: "SelectedUnavailable", available: false },
      { code: "MA-4", model: "Compatible", compatible: true }
    ]);
    const groups = groupOptions(list, new Set(["MA-3"]), false);
    assert.deepEqual(
      groups.map((group) => group.modelName),
      ["SelectedUnavailable", "Compatible", "Incompatible"]
    );
    assert.deepEqual([groups[0]?.new?.selected, groups[0]?.new?.block], [true, "unavailable"]);
    assert.equal(groups[1]?.new?.block, null);
    assert.equal(groups[2]?.new?.block, "incompatible");
  });
  it("locks every choice that is not chosen once the slot is full (storage), and keeps the chosen ones open to be removed", () => {
    const list = options([{ code: "MA-1" }, { code: "MA-2", model: "B" }, { code: "MA-3", model: "C", available: false }]);
    const groups = groupOptions(list, new Set(["MA-1"]), false, true);
    assert.deepEqual(groups.map((group) => group.new?.block), [null, "full"]);
    assert.equal(groups[0]?.new?.selected, true);
    assert.deepEqual(groupOptions(list, new Set(["MA-1"]), false).map((group) => group.new?.block), [null, null]);
  });
  it("prefers the selected unit, then pickable, then incompatible, then cheaper", () => {
    const pick = (specs: Spec[], selected: string[] = []) => groupOptions(options(specs), new Set(selected), false)[0]?.new?.code;
    assert.equal(pick([{ code: "MA-1", available: false }, { code: "MA-2", compatible: false }]), "MA-2");
    assert.equal(pick([{ code: "MA-1", compatible: false }, { code: "MA-2", alone: 500 }]), "MA-2");
    assert.equal(pick([{ code: "MA-1", alone: 300 }, { code: "MA-2", alone: 200 }]), "MA-2");
    assert.equal(pick([{ code: "MA-1", alone: 100 }, { code: "MA-2", alone: 900 }], ["MA-2"]), "MA-2");
  });
  it("takes the first thumbnail it finds and returns nothing for no options", () => {
    const groups = groupOptions(options([{ code: "MA-1" }, { code: "MA-2", thumb: "t2" }, { code: "MA-3", thumb: "t3" }]), new Set(), false);
    assert.equal(groups[0]?.thumbnailStorageKey, "t2");
    assert.deepEqual(groupOptions([], new Set(), false), []);
  });
  it("hides incompatible groups when compatibleOnly is enabled including selected ones", () => {
    const groups = groupOptions(
      options([
        { code: "MA-1", model: "Compat", compatible: true },
        { code: "MA-2", model: "Incompat", compatible: false },
        { code: "MA-3", model: "SelectedIncompat", compatible: false }
      ]),
      new Set(["MA-3"]),
      false
    );
    const filtered = filterCompatibleGroups(groups, true);
    assert.deepEqual(filtered.visible.map((g) => g.modelName), ["Compat"]);
    assert.equal(filtered.hiddenIncompatible, 2);

    const mixed = groupOptions(options([{ code: "a", compatible: false }, { code: "b", condition: "Used" }]), new Set(["a"]), false);
    assert.equal(filterCompatibleGroups(mixed, true).visible[0]?.new, null);
    assert.equal(filterCompatibleGroups(mixed, true).visible[0]?.used?.code, "b");
    const all = filterCompatibleGroups(groups, false);
    assert.equal(all.visible.length, 3);
    assert.equal(all.hiddenIncompatible, 0);
  });
});

it("quotes the lower eligible builder price and prefers it when ranking duplicate models", () => {
  const pool = options([{ code: "A", alone: 100 }, { code: "B", alone: 110 }]);
  const second = pool[1]!;
  second.item.offerPrice = 85;
  const choice = groupOptions(pool, new Set(), false)[0]?.new;
  assert.equal(choice?.code, "B");
  assert.equal(choice?.price, 85);
  assert.equal(choice?.previousPrice, 110);
  const build = groupOptions([second], new Set(), true)[0]?.new;
  assert.equal(build?.price, 80);
  assert.equal(build?.previousPrice, undefined);
});
