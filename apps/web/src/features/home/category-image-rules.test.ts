import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { categoryShowcaseImage } from "./category-image-rules.ts";

describe("categoryShowcaseImage", () => {
  it("returns the bundled transparent studio PNG for flagship hardware categories", () => {
    assert.equal(categoryShowcaseImage("graphics-cards"), "/images/categories/gpu.png");
    assert.equal(categoryShowcaseImage("processors"), "/images/categories/cpu.png");
    assert.equal(categoryShowcaseImage("motherboards"), "/images/categories/motherboard.png");
    assert.equal(categoryShowcaseImage("memory-ram"), "/images/categories/ram.png");
    assert.equal(categoryShowcaseImage("pc-cases"), "/images/categories/case.png");
    assert.equal(categoryShowcaseImage("monitors"), "/images/categories/monitor.png");
  });

  it("respects an explicit picked icon key over slug heuristics", () => {
    assert.equal(categoryShowcaseImage("custom-slug", "gpu"), "/images/categories/gpu.png");
  });

  it("falls back to the product photo when no bundled studio cutout exists", () => {
    assert.equal(categoryShowcaseImage("storage-ssd", null, "/media/ssd.webp"), "/media/ssd.webp");
    assert.equal(categoryShowcaseImage("power-supplies", "power"), undefined);
  });
});
