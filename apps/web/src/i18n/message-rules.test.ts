import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { storefrontMessages } from "./message-rules.ts";

for (const locale of ["en", "ar"]) {
  test(`${locale} public messages exclude staff and kit without altering the shared dictionary`, () => {
    const messages = JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));
    const slim = storefrontMessages(Object.freeze(messages));
    for (const key of ["admin", "cashier", "kit"]) {
      assert.ok(messages[key]);
      assert.ok(!(key in slim));
    }
    for (const key of ["catalog", "product", "checkout", "cart", "auth", "remoteScanner", "fullScreenScanner"] as const) {
      assert.ok(slim[key]);
      assert.equal(slim[key], messages[key]);
    }
    assert.ok(JSON.stringify(slim).length < JSON.stringify(messages).length / 2);
  });
}
