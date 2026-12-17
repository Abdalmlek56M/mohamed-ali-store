import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeCode128Auto, encodeCode128B, generateStoreSerialCode, sanitizeBarcodeText } from "./barcode-code128.ts";

describe("barcode-code128", () => {
  it("encodes store codes and hardware serials with exact ISO Code 128B module geometry", () => {
    const encoded = encodeCode128B("MA-0042");
    assert.ok(encoded);
    assert.equal(encoded.value, "MA-0042");
    // Quiet(10) + Start(11) + 7 chars(77) + Checksum(11) + Stop(13) + Quiet(10) = 132 modules
    assert.equal(encoded.totalModules, 132);
    // Start B begins with a 2-module bar at x=10; Stop ends at 122 with a 2-module bar
    assert.deepEqual(encoded.bars[0], { x: 10, width: 2 });
    const last = encoded.bars[encoded.bars.length - 1];
    assert.ok(last);
    assert.equal(last.x + last.width, 122);
    assert.equal(last.width, 2);
  });

  it("compresses digit runs in Code 128 Auto to widen bars on compact stickers", () => {
    const b = encodeCode128B("MAS-261217-0001");
    const auto = encodeCode128Auto("MAS-261217-0001");
    assert.ok(b && auto);
    assert.equal(auto.value, "MAS-261217-0001");
    assert.ok(auto.totalModules < b.totalModules, `expected ${auto.totalModules} < ${b.totalModules}`);
  });

  it("strips non-ASCII characters and returns null on empty input", () => {
    assert.equal(sanitizeBarcodeText("  SN-12400F\n "), "SN-12400F");
    assert.equal(encodeCode128B("   "), null);
    assert.equal(encodeCode128B("عربي فقط"), null);
  });

  it("generates deterministic store serial codes from item codes and dates", () => {
    assert.equal(generateStoreSerialCode("MA-0042", 1), "MA-0042-01");
    assert.equal(generateStoreSerialCode("ma-0042", 12), "MA-0042-12");
    assert.equal(generateStoreSerialCode(null, 7, new Date("2026-12-17T00:00:00Z")), "MAS-261217-0007");
  });
});
