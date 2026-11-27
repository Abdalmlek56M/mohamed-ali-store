import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BUILDS_PAGE_SIZE, buildCondition, conditionCounts, listBuilds, unitSlot } from "./builds-list-rules.ts";

const build = (salePrice: number, ...conditions: string[]) => ({ salePrice, units: conditions.map((condition) => ({ condition })) });

describe("buildCondition / conditionCounts", () => {
  it("is New only when every part is new", () => {
    assert.equal(buildCondition([{ condition: "New" }, { condition: "New" }]), "New");
    assert.equal(buildCondition([{ condition: "New" }, { condition: "Used" }]), "Used");
  });
  it("counts new and used parts", () => {
    assert.deepEqual(conditionCounts([{ condition: "New" }, { condition: "Used" }, { condition: "Used" }]), { New: 1, Used: 2 });
  });
});

describe("listBuilds", () => {
  const all = [build(30000, "New"), build(10000, "Used"), build(20000, "New", "Used")];
  const state = { condition: null, sort: "default", page: 1 } as const;

  it("keeps the shop's order by default", () => {
    assert.deepEqual(listBuilds(all, state).items.map((item) => item.salePrice), [30000, 10000, 20000]);
  });
  it("sorts by price both ways without touching the input", () => {
    assert.deepEqual(listBuilds(all, { ...state, sort: "price_asc" }).items.map((item) => item.salePrice), [10000, 20000, 30000]);
    assert.deepEqual(listBuilds(all, { ...state, sort: "price_desc" }).items.map((item) => item.salePrice), [30000, 20000, 10000]);
    assert.equal(all[0]?.salePrice, 30000);
  });
  it("filters by condition", () => {
    assert.equal(listBuilds(all, { ...state, condition: "Used" }).total, 2);
    assert.equal(listBuilds(all, { ...state, condition: "New" }).total, 1);
  });
  it("cuts pages and brings an out-of-range page back", () => {
    const many = Array.from({ length: BUILDS_PAGE_SIZE + 3 }, (_, index) => build(index, "New"));
    assert.equal(listBuilds(many, { ...state, page: 2 }).items.length, 3);
    const far = listBuilds(many, { ...state, page: 9 });
    assert.equal(far.page, 2);
    assert.equal(far.total, many.length);
    assert.equal(listBuilds([], state).page, 1);
  });
});

describe("unitSlot", () => {
  const slots = [{ slot: "CPU", categoryIds: ["c1", "c2"] }, { slot: "GPU", categoryIds: ["g1"] }];
  it("finds the slot that covers the category", () => {
    assert.equal(unitSlot("c2", slots), "CPU");
    assert.equal(unitSlot("g1", slots), "GPU");
  });
  it("is null for an unknown or missing category", () => {
    assert.equal(unitSlot("x", slots), null);
    assert.equal(unitSlot(null, slots), null);
  });
});
