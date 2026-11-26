import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pageItems, pageRange } from "./pagination-rules.ts";

describe("pageItems", () => {
  it("lists every page when there are 7 or fewer", () => {
    assert.deepEqual(pageItems(1, 1), [1]);
    assert.deepEqual(pageItems(3, 7), [1, 2, 3, 4, 5, 6, 7]);
  });

  it("keeps the first pages together near the start", () => {
    assert.deepEqual(pageItems(1, 20), [1, 2, 3, 4, "gap", 20]);
    assert.deepEqual(pageItems(3, 20), [1, 2, 3, 4, "gap", 20]);
  });

  it("keeps the last pages together near the end", () => {
    assert.deepEqual(pageItems(20, 20), [1, "gap", 17, 18, 19, 20]);
    assert.deepEqual(pageItems(18, 20), [1, "gap", 17, 18, 19, 20]);
  });

  it("shows gaps on both sides in the middle", () => {
    assert.deepEqual(pageItems(10, 20), [1, "gap", 9, 10, 11, "gap", 20]);
  });

  it("shows the page instead of a gap that would hide only one", () => {
    assert.deepEqual(pageItems(5, 20), [1, "gap", 4, 5, 6, "gap", 20]);
    assert.deepEqual(pageItems(4, 20), [1, 2, 3, 4, 5, "gap", 20]);
  });
});

describe("pageRange", () => {
  it("returns the 1-based range shown on a page", () => {
    assert.deepEqual(pageRange(1, 24, 310), { from: 1, to: 24 });
    assert.deepEqual(pageRange(2, 24, 310), { from: 25, to: 48 });
    assert.deepEqual(pageRange(13, 24, 310), { from: 289, to: 310 });
  });

  it("returns zeros for an empty list", () => {
    assert.deepEqual(pageRange(1, 24, 0), { from: 0, to: 0 });
  });
});
