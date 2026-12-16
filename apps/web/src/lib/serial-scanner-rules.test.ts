import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeScannedSerial, SUPPORTED_BARCODE_FORMATS } from "./serial-scanner-rules.ts";

describe("normalizeScannedSerial", () => {
  it("keeps standard English/numeric serials intact and strips newlines", () => {
    assert.equal(normalizeScannedSerial("  SN-RTX4070-9912\r\n"), "SN-RTX4070-9912");
  });

  it("converts Arabic-Indic and Persian digits to Western digits", () => {
    assert.equal(normalizeScannedSerial("MA-٠١٢٣٤٥٦٧٨٩"), "MA-0123456789");
  });

  it("recovers English serials scanned while Windows keyboard was on Arabic layout", () => {
    // "س"->S, "ن"->K? Wait: "س"->S, "ى"->N, "لا"->B, "ض"->Q
    assert.equal(normalizeScannedSerial("سى-لا1234"), "SN-B1234");
  });

  it("lists all standard hardware box barcode formats", () => {
    assert.ok(SUPPORTED_BARCODE_FORMATS.includes("code_128"));
    assert.ok(SUPPORTED_BARCODE_FORMATS.includes("code_39"));
    assert.ok(SUPPORTED_BARCODE_FORMATS.includes("ean_13"));
    assert.ok(SUPPORTED_BARCODE_FORMATS.includes("data_matrix"));
    assert.ok(SUPPORTED_BARCODE_FORMATS.includes("qr_code"));
  });
});
