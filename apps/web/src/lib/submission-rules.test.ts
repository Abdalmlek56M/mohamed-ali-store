import assert from "node:assert/strict";
import { it } from "node:test";
import { newSubmission, sameSubmission } from "./submission-rules.ts";

it("replays the exact confirmed body only for an unchanged submission", () => {
  const signature = JSON.stringify(["order", "Cash", 50, "drawer"]);
  const first = newSubmission(signature, { amount: 50, rowVersion: 2 });
  assert.match(first.body.idempotencyKey, /^[\da-f-]{36}$/i);
  assert.equal(sameSubmission(first, signature)?.body, first.body);
  assert.equal(sameSubmission(null, signature), null);
  for (const changed of [["other", "Cash", 50, "drawer"], ["order", "Wallet", 50, "drawer"],
    ["order", "Cash", 51, "drawer"], ["order", "Cash", 50, "other"]]) {
    assert.equal(sameSubmission(first, JSON.stringify(changed)), null);
  }
  assert.notEqual(newSubmission(signature, { amount: 50 }).body.idempotencyKey, first.body.idempotencyKey);
});
