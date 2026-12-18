import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isLowResolution,
  markDuplicateFiles,
  retryFailedItems,
  summarizeUploadQueue
} from "./photo-upload-rules.ts";

describe("photo-upload-rules", () => {
  it("detects duplicates against existing photos and within the same batch", () => {
    const result = markDuplicateFiles(
      [
        { name: "a.jpg", hash: "AAA" },
        { name: "b.jpg", hash: "bbb" },
        { name: "b-copy.jpg", hash: "BBB" },
        { name: "no-hash.jpg", hash: null }
      ],
      ["aaa"]
    );
    assert.deepEqual(
      result.map((r) => [r.name, r.duplicate]),
      [
        ["a.jpg", true],
        ["b.jpg", false],
        ["b-copy.jpg", true],
        ["no-hash.jpg", false]
      ]
    );
  });

  it("summarizes queue progress and retries failed uploads cleanly", () => {
    const queue = [
      { id: "1", status: "done" as const },
      { id: "2", status: "failed" as const, error: "Network" },
      { id: "3", status: "uploading" as const },
      { id: "4", status: "queued" as const }
    ];
    assert.deepEqual(summarizeUploadQueue(queue), {
      total: 4,
      done: 1,
      failed: 1,
      inFlight: 2,
      percent: 50
    });

    const retried = retryFailedItems(queue);
    assert.equal(retried[1]?.status, "queued");
    assert.equal(retried[1]?.error, undefined);
    assert.equal(retried[0]?.status, "done");
  });

  it("flags low-resolution product photos below 600px", () => {
    assert.equal(isLowResolution(400, 400), true);
    assert.equal(isLowResolution(2000, 2000), false);
    assert.equal(isLowResolution(null, null), false);
  });
});
