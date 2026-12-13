import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  stocktakeOutcomeKey,
  stocktakeOutcomeTone,
  stocktakeProgress,
  stocktakeStatusKey,
  stocktakeStatusTone
} from "./stocktake-rules.ts";

describe("stocktake rules", () => {
  it("maps statuses and tones safely", () => {
    assert.equal(stocktakeStatusKey("Open"), "Open");
    assert.equal(stocktakeStatusKey("Completed"), "Completed");
    assert.equal(stocktakeStatusKey("Cancelled"), "Cancelled");
    assert.equal(stocktakeStatusKey("Other"), "Open");
    assert.equal(stocktakeStatusTone("Completed"), "success");
    assert.equal(stocktakeStatusTone("Cancelled"), "danger");
    assert.equal(stocktakeStatusTone("Open"), "brand");
  });

  it("maps scan outcomes and tones safely", () => {
    assert.equal(stocktakeOutcomeKey("Matched"), "Matched");
    assert.equal(stocktakeOutcomeKey("Unexpected"), "Unexpected");
    assert.equal(stocktakeOutcomeKey("Unknown"), "Unknown");
    assert.equal(stocktakeOutcomeKey("Other"), "Unknown");
    assert.equal(stocktakeOutcomeTone("Matched"), "success");
    assert.equal(stocktakeOutcomeTone("Unexpected"), "warning");
    assert.equal(stocktakeOutcomeTone("Unknown"), "danger");
  });

  it("computes clamped progress percentage", () => {
    assert.equal(stocktakeProgress(0, 0), 0);
    assert.equal(stocktakeProgress(5, 10), 50);
    assert.equal(stocktakeProgress(12, 10), 100);
    assert.equal(stocktakeProgress(-1, 10), 0);
  });
});
