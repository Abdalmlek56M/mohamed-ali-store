import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Schemas } from "@mas/api-client";
import { ALTERNATIVES_MAX, pickRelatedItems, RELATED_MAX, soldOutAlternatives } from "./related-items.ts";

type Card = Schemas["StoreItemCard"];

const card = (code: string, available = 3): Card => ({
  code,
  slug: code.toLowerCase(),
  modelName: code,
  condition: "New",
  available,
  prices: { alone: 100, withBoard: 100, inBuild: 100 }
} as Card);

describe("soldOutAlternatives", () => {
  it("offers only items that are in stock, keeping the order of the related list", () => {
    const related = [card("MA-1", 0), card("MA-2"), card("MA-3", 0), card("MA-4")];
    assert.deepEqual(soldOutAlternatives(related).map((item) => item.code), ["MA-2", "MA-4"]);
  });

  it("offers at most three, and nothing when nothing is in stock", () => {
    const many = Array.from({ length: 8 }, (_, index) => card(`MA-${index + 1}`));
    assert.equal(soldOutAlternatives(many).length, ALTERNATIVES_MAX);
    assert.deepEqual(soldOutAlternatives([card("MA-1", 0)]), []);
  });
});

describe("pickRelatedItems", () => {
  it("leaves out the current item, de-duplicates and puts available items first", () => {
    const items = pickRelatedItems("MA-0", [card("MA-1", 0), card("MA-0"), card("MA-2", 1), card("MA-1", 0)]);
    assert.deepEqual(items.map((item) => item.code), ["MA-2", "MA-1"]);
  });

  it("keeps the same category when it already has six items", () => {
    const same = ["MA-1", "MA-2", "MA-3", "MA-4", "MA-5", "MA-6"].map((code) => card(code));
    const items = pickRelatedItems("MA-0", same, [card("MA-7")]);
    assert.deepEqual(items.map((item) => item.code), ["MA-1", "MA-2", "MA-3", "MA-4", "MA-5", "MA-6"]);
  });

  it("fills from the parent category, then from the newest items", () => {
    const same = [card("MA-1"), card("MA-2")];
    const parent = [card("MA-3"), card("MA-4")];
    const newest = [card("MA-5"), card("MA-6"), card("MA-1")];
    assert.deepEqual(
      pickRelatedItems("MA-0", same, parent, newest).map((item) => item.code),
      ["MA-1", "MA-2", "MA-3", "MA-4", "MA-5", "MA-6"]
    );
  });

  it("never returns more than the cap", () => {
    const many = Array.from({ length: 20 }, (_, index) => card(`MA-${index + 1}`));
    assert.equal(pickRelatedItems("MA-0", many).length, RELATED_MAX);
  });
});
