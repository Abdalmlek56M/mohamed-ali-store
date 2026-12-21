import { it } from "node:test";
import assert from "node:assert/strict";
import { readIds } from "./shortcut-rules.ts";

it("recovers from invalid storage and preserves the order of distinct page identifiers", () => {
  assert.deepEqual(readIds("bad-json"), []);
  assert.deepEqual(readIds('[1,"orders",null,"","stock","orders"]'), ["orders", "stock"]);
});
