import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SHARE_NAME_MAX, builderPath, cleanShareName, clearSlot, parseBuilderParams, parsePartsParam, partsOf, partsParam, pickInSlot, quantityCeiling,
  quotePath, removeCode, resolveBuilderEvaluation, setQuantity, sharedBuildUrl, slotHasRoom, unitsIn
} from "./builder-state.ts";
import { MAX_PARTS } from "./slot-limits.ts";

describe("parsePartsParam", () => {
  it("reads codes with optional quantities", () => {
    assert.deepEqual(parsePartsParam("MA-1,ma-2:2"), [{ code: "MA-1", quantity: 1 }, { code: "MA-2", quantity: 2 }]);
  });
  it("is empty for missing or empty input", () => {
    assert.deepEqual(parsePartsParam(undefined), []);
    assert.deepEqual(parsePartsParam(""), []);
  });
  it("drops bad codes and repeats, and resets bad quantities to 1", () => {
    assert.deepEqual(parsePartsParam("XX-1,MA-1,MA-1:3,MA-2:9,MA-3:0,MA-4:abc, MA-5 ,MA-"), [
      { code: "MA-1", quantity: 1 },
      { code: "MA-2", quantity: 1 },
      { code: "MA-3", quantity: 1 },
      { code: "MA-4", quantity: 1 },
      { code: "MA-5", quantity: 1 }
    ]);
    assert.equal(parsePartsParam("MA-1:6")[0]?.quantity, 6);
    assert.equal(parsePartsParam("MA-1:7")[0]?.quantity, 1);
    assert.equal(parsePartsParam("MA-1:2.7")[0]?.quantity, 2);
  });
  it("keeps at most MAX_PARTS", () => {
    const value = Array.from({ length: MAX_PARTS + 3 }, (_, index) => `MA-${index + 1}`).join(",");
    assert.equal(parsePartsParam(value).length, MAX_PARTS);
  });
});

describe("partsParam and paths", () => {
  it("round-trips and omits quantity 1", () => {
    const parts = [{ code: "MA-1", quantity: 1 }, { code: "MA-2", quantity: 3 }];
    assert.equal(partsParam(parts), "MA-1,MA-2:3");
    assert.deepEqual(parsePartsParam(partsParam(parts)), parts);
  });
  it("builds builder and quote paths, bare when empty", () => {
    assert.equal(builderPath([]), "/builder");
    assert.equal(quotePath([]), "/builder/quote");
    assert.equal(builderPath([{ code: "MA-1", quantity: 2 }]), "/builder?parts=MA-1%3A2");
    assert.equal(quotePath([{ code: "MA-1", quantity: 1 }]), "/builder/quote?parts=MA-1");
  });
});

describe("parseBuilderParams", () => {
  it("reads parts, a saved token and a build code", () => {
    assert.deepEqual(parseBuilderParams({ parts: "MA-1", saved: " abcdefgh12 ", from: "bld-5" }), {
      parts: [{ code: "MA-1", quantity: 1 }],
      saved: "abcdefgh12",
      from: "BLD-5"
    });
  });
  it("ignores malformed values", () => {
    assert.deepEqual(parseBuilderParams({ saved: "short", from: "MA-1" }), { parts: [], saved: null, from: null });
    assert.deepEqual(parseBuilderParams({}), { parts: [], saved: null, from: null });
    assert.equal(parseBuilderParams({ saved: "has space token" }).saved, null);
  });
  it("takes the first of repeated params", () => {
    assert.equal(parseBuilderParams({ from: ["BLD-1", "BLD-2"] }).from, "BLD-1");
  });
});

describe("cleanShareName", () => {
  it("trims, collapses spaces and returns null when empty", () => {
    assert.equal(cleanShareName("  جهاز   الألعاب  "), "جهاز الألعاب");
    assert.equal(cleanShareName("   "), null);
  });
  it("cuts to the API limit", () => {
    assert.equal(cleanShareName("x".repeat(150))?.length, SHARE_NAME_MAX);
  });
});

describe("sharedBuildUrl", () => {
  it("keeps the language prefix and drops the builder path", () => {
    assert.equal(sharedBuildUrl("https://mohamedalistore.com", "/en/builder", "abc12345"), "https://mohamedalistore.com/en/b/abc12345");
    assert.equal(sharedBuildUrl("https://mohamedalistore.com", "/builder", "abc12345"), "https://mohamedalistore.com/b/abc12345");
  });
});

describe("partsOf", () => {
  it("maps an evaluation's parts to inputs", () => {
    const evaluation = { parts: [{ item: { code: "MA-9" }, quantity: 2 }] } as unknown as Parameters<typeof partsOf>[0];
    assert.deepEqual(partsOf(evaluation), [{ code: "MA-9", quantity: 2 }]);
  });
});

describe("choosing in a slot", () => {
  const slotOf = new Map([["MA-1", "CPU"], ["MA-2", "GPU"], ["MA-3", "CPU"], ["MA-4", "SSD"], ["MA-5", "SSD"], ["MA-6", "SSD"], ["MA-7", "SSD"], ["MA-8", "FAN"], ["MA-9", "FAN"], ["MA-10", "RAM"], ["MA-11", "RAM"]]);
  const one = (code: string, quantity = 1) => ({ code, quantity });

  it("replaces what a one-model slot held, with quantity 1", () => {
    assert.deepEqual(pickInSlot([one("MA-1"), one("MA-2")], slotOf, "CPU", "MA-3"), [one("MA-2"), one("MA-3")]);
  });
  it("leaves a chosen one-model part alone, quantity included", () => {
    assert.deepEqual(pickInSlot([one("MA-2", 3)], slotOf, "GPU", "MA-2"), [one("MA-2", 3)]);
  });
  it("keeps the quantity of memory and fans when another model replaces them, clamped to available stock when known", () => {
    assert.deepEqual(pickInSlot([one("MA-8", 4)], slotOf, "FAN", "MA-9"), [one("MA-9", 4)]);
    assert.deepEqual(pickInSlot([one("MA-8", 4)], slotOf, "FAN", "MA-9", 6), [one("MA-9", 4)]);
    assert.deepEqual(pickInSlot([one("MA-8", 4)], slotOf, "FAN", "MA-9", 2), [one("MA-9", 2)]);
    assert.deepEqual(pickInSlot([one("MA-10", 2)], slotOf, "RAM", "MA-11"), [one("MA-11", 2)]);
    assert.deepEqual(pickInSlot([one("MA-10", 2)], slotOf, "RAM", "MA-11", 1), [one("MA-11", 1)]);
  });
  it("adds drives one at a time, up to three pieces, and a chosen drive is taken out by choosing it again", () => {
    let parts = pickInSlot([], slotOf, "SSD", "MA-4");
    parts = pickInSlot(parts, slotOf, "SSD", "MA-5");
    parts = pickInSlot(parts, slotOf, "SSD", "MA-6");
    assert.deepEqual(parts, [one("MA-4"), one("MA-5"), one("MA-6")]);
    assert.equal(slotHasRoom(parts, slotOf, "SSD"), false);
    assert.deepEqual(pickInSlot(parts, slotOf, "SSD", "MA-7"), parts);
    assert.deepEqual(pickInSlot(parts, slotOf, "SSD", "MA-5"), [one("MA-4"), one("MA-6")]);
  });
  it("counts the pieces of a slot by quantity", () => {
    const parts = [one("MA-4", 2), one("MA-5"), one("MA-2")];
    assert.equal(unitsIn(parts, slotOf, "SSD"), 3);
    assert.equal(slotHasRoom(parts, slotOf, "SSD"), false);
    assert.equal(slotHasRoom(parts, slotOf, "GPU"), true);
  });
  it("empties a slot of every part in it", () => {
    assert.deepEqual(clearSlot([one("MA-1"), one("MA-4"), one("MA-5"), one("MA-2")], slotOf, "SSD"), [one("MA-1"), one("MA-2")]);
  });
  it("sets a quantity between one and what the slot has room for", () => {
    assert.deepEqual(setQuantity([one("MA-8")], slotOf, "FAN", "MA-8", 6), [one("MA-8", 6)]);
    assert.deepEqual(setQuantity([one("MA-8")], slotOf, "FAN", "MA-8", 9), [one("MA-8", 6)]);
    assert.deepEqual(setQuantity([one("MA-8", 3)], slotOf, "FAN", "MA-8", 0), [one("MA-8")]);
    assert.deepEqual(setQuantity([one("MA-10")], slotOf, "RAM", "MA-10", 5), [one("MA-10", 4)]);
    assert.deepEqual(setQuantity([one("MA-4"), one("MA-5")], slotOf, "SSD", "MA-4", 3), [one("MA-4", 2), one("MA-5")]);
  });
  it("tells the ceiling of one part", () => {
    assert.equal(quantityCeiling([one("MA-8")], slotOf, "FAN", "MA-8"), 6);
    assert.equal(quantityCeiling([one("MA-10")], slotOf, "RAM", "MA-10"), 4);
    assert.equal(quantityCeiling([one("MA-4"), one("MA-5", 2)], slotOf, "SSD", "MA-4"), 1);
  });
  it("removes a code", () => {
    const parts = [one("MA-1"), one("MA-2")];
    assert.deepEqual(removeCode(parts, "MA-1"), [one("MA-2")]);
    assert.deepEqual(removeCode(parts, "MA-99"), parts);
  });
});

describe("resolveBuilderEvaluation", () => {
  const empty = { id: "empty" };
  const loaded = { id: "loaded" };

  it("keeps the last known evaluation visible while an SSE re-check is in flight", () => {
    const settled = resolveBuilderEvaluation("MA-1,MA-2", 0, { key: "MA-1,MA-2", attempt: 0, evaluation: loaded }, null, empty);
    assert.deepEqual(settled, { evaluation: loaded, checking: false, checkFailed: false });

    const refreshing = resolveBuilderEvaluation("MA-1,MA-2", 1, { key: "MA-1,MA-2", attempt: 0, evaluation: loaded }, null, empty);
    assert.deepEqual(refreshing, { evaluation: loaded, checking: true, checkFailed: false });
  });

  it("returns empty with checking=false when no parts are selected and reports check failure", () => {
    assert.deepEqual(resolveBuilderEvaluation("", 2, { key: "MA-1", attempt: 1, evaluation: loaded }, null, empty), {
      evaluation: empty,
      checking: false,
      checkFailed: false
    });
    assert.deepEqual(resolveBuilderEvaluation("MA-1", 1, { key: "MA-1", attempt: 0, evaluation: loaded }, "MA-1", empty), {
      evaluation: loaded,
      checking: false,
      checkFailed: true
    });
  });
});
