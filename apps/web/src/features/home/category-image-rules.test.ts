import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { categoryShowcaseImage } from "./category-image-rules.ts";

describe("categoryShowcaseImage", () => {
  it("returns bundled official transparent hardware PNGs for all 10 flagship categories", () => {
    assert.equal(categoryShowcaseImage("graphics-cards"), "/images/categories/gpu-v2.png");
    assert.equal(categoryShowcaseImage("processors"), "/images/categories/cpu-v2.png");
    assert.equal(categoryShowcaseImage("motherboards"), "/images/categories/motherboard-v2.png");
    assert.equal(categoryShowcaseImage("memory"), "/images/categories/ram-v2.png");
    assert.equal(categoryShowcaseImage("storage"), "/images/categories/storage-v2.png");
    assert.equal(categoryShowcaseImage("cases"), "/images/categories/case-v3.png");
    assert.equal(categoryShowcaseImage("monitors"), "/images/categories/monitor-v2.png");
    assert.equal(categoryShowcaseImage("cooling"), "/images/categories/cooling-v2.png");
    assert.equal(categoryShowcaseImage("power-supplies"), "/images/categories/power-v2.png");
    assert.equal(categoryShowcaseImage("accessories"), "/images/categories/accessories-v2.png");
  });

  it("respects an explicit picked icon key over slug heuristics", () => {
    assert.equal(categoryShowcaseImage("custom-slug", "gpu"), "/images/categories/gpu-v2.png");
  });

  it("falls back to the product photo when no bundled flagship cutout exists", () => {
    assert.equal(categoryShowcaseImage("gaming-keyboards", "keyboard", "/media/kb.webp"), "/media/kb.webp");
    assert.equal(categoryShowcaseImage("cables", "cable"), undefined);
  });
});
