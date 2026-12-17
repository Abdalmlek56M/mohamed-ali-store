import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { categoryShowcaseImage } from "./category-image-rules.ts";

describe("categoryShowcaseImage", () => {
  it("returns bundled official transparent hardware PNGs for all 9 flagship categories", () => {
    assert.equal(categoryShowcaseImage("graphics-cards"), "/images/categories/gpu.png");
    assert.equal(categoryShowcaseImage("processors"), "/images/categories/cpu.png");
    assert.equal(categoryShowcaseImage("motherboards"), "/images/categories/motherboard.png");
    assert.equal(categoryShowcaseImage("memory-ram"), "/images/categories/ram.png");
    assert.equal(categoryShowcaseImage("storage-ssd"), "/images/categories/storage.png");
    assert.equal(categoryShowcaseImage("pc-cases"), "/images/categories/case.png");
    assert.equal(categoryShowcaseImage("monitors"), "/images/categories/monitor.png");
    assert.equal(categoryShowcaseImage("cpu-cooling"), "/images/categories/cooling.png");
    assert.equal(categoryShowcaseImage("power-supplies"), "/images/categories/power.png");
  });

  it("respects an explicit picked icon key over slug heuristics", () => {
    assert.equal(categoryShowcaseImage("custom-slug", "gpu"), "/images/categories/gpu.png");
  });

  it("falls back to the product photo when no bundled flagship cutout exists", () => {
    assert.equal(categoryShowcaseImage("gaming-keyboards", "keyboard", "/media/kb.webp"), "/media/kb.webp");
    assert.equal(categoryShowcaseImage("cables", "cable"), undefined);
  });
});
