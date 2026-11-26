import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pageWindow } from "./page-window-rules.ts";

describe("pageWindow", () => {
  it("lists every page when there are few", () => {
    assert.deepEqual(pageWindow(2, 4), [1, 2, 3, 4]);
    assert.deepEqual(pageWindow(1, 1), [1]);
  });

  it("keeps first, last and the neighbours of the current page, with gaps", () => {
    assert.deepEqual(pageWindow(10, 20), [1, "gap", 9, 10, 11, "gap", 20]);
    assert.deepEqual(pageWindow(1, 20), [1, 2, "gap", 20]);
    assert.deepEqual(pageWindow(20, 20), [1, "gap", 19, 20]);
  });

  it("fills a single skipped page instead of a gap", () => {
    assert.deepEqual(pageWindow(4, 8), [1, 2, 3, 4, 5, "gap", 8]);
  });

  it("returns nothing without pages", () => {
    assert.deepEqual(pageWindow(1, 0), []);
  });
});
