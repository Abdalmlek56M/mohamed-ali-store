import assert from "node:assert/strict";
import { it } from "node:test";
import { acceptedImage, mediaDraft, mediaFields, mediaIssue } from "./media-rules.ts";

const draft = { ...mediaDraft(null), titleEn: "Graphics", altAr: "بطاقة رسوميات" };

it("requires a title and alternative text with cross-language fallback, and plain text only", () => {
  assert.equal(mediaIssue(draft), null);
  assert.equal(mediaIssue({ ...draft, altAr: " " }), "required");
  assert.equal(mediaIssue({ ...draft, captionEn: "<b>" }), "plain");
});

it("handles Arabic commas, duplicate tags and limits before the server truncates", () => {
  assert.equal(mediaFields({ ...draft, tags: "GPU، RTX ,gpu,,  " }).tags, "GPU,RTX");
  assert.equal(mediaIssue({ ...draft, tags: "a".repeat(33) }), "tagHint");
  assert.equal(mediaIssue({ ...draft, tags: "0,1,2,3,4,5,6,7,8,9,10" }), "tagHint");
});

it("accepts supported images within the preview upload limit", () => {
  const size = 12 * 1024 * 1024;
  assert.ok(acceptedImage({ type: "image/webp", size }));
  assert.ok(!acceptedImage({ type: "image/png", size: size + 1 }));
  assert.ok(!acceptedImage({ type: "image/svg+xml", size: 300 }));
});
