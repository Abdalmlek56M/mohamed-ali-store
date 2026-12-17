import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyBarcodeValue,
  extractHardwareSerials,
  normalizeScannedSerial,
  rankDetectedCodes,
  SUPPORTED_BARCODE_FORMATS
} from "./serial-scanner-rules.ts";

describe("normalizeScannedSerial", () => {
  it("keeps standard English/numeric serials intact and strips newlines", () => {
    assert.equal(normalizeScannedSerial("  SN-12400F-9981\r\n"), "SN-12400F-9981");
  });

  it("converts Arabic-Indic and Persian digits to Western digits", () => {
    assert.equal(normalizeScannedSerial("١٢٣٤٥٦٧٨٩٠"), "1234567890");
    assert.equal(normalizeScannedSerial("۱۲۳۴۵"), "12345");
  });

  it("recovers English serials scanned while Windows keyboard was on Arabic layout", () => {
    // Typing "SN-123B" on Windows Arabic keyboard produces "سى-123لا"
    assert.equal(normalizeScannedSerial("سى-١٢٣لا"), "SN-123B");
    assert.equal(normalizeScannedSerial("ؤحع-4070"), "CPU-4070");
  });

  it("lists all standard hardware box barcode formats", () => {
    assert.ok(SUPPORTED_BARCODE_FORMATS.includes("code_128"));
    assert.ok(SUPPORTED_BARCODE_FORMATS.includes("code_39"));
    assert.ok(SUPPORTED_BARCODE_FORMATS.includes("ean_13"));
    assert.ok(SUPPORTED_BARCODE_FORMATS.includes("qr_code"));
  });
});

describe("extractHardwareSerials & multi-barcode ranking", () => {
  it("extracts exact Serial No and Part No from real ASUS motherboard OCR output", () => {
    const ocr = `
      Serial No.:ECMOBX004180 Ti
      Part No.:90MB0JGO — MOXCNO
      RAMPAGE V EXTREME LL
    `;
    const list = extractHardwareSerials(ocr);
    assert.equal(list[0]?.value, "ECMOBX004180");
    assert.equal(list[0]?.kind, "serial");
    assert.ok(list.some((item) => item.value === "90MB0JGO-MOXCNO" && item.kind === "part"));
  });

  it("extracts exact Serial No from tilted/clipped ASRock GPU OCR output", () => {
    const ocr = `
      PartNo © oo — cA3YZZ-00UM aE [
      erial NO: FCFVWA000123 |
      Model : Ax7900XT pG 2460
    `;
    const list = extractHardwareSerials(ocr);
    assert.equal(list[0]?.value, "FCFVWA000123");
    assert.equal(list[0]?.kind, "serial");
  });

  it("ranks Serial No above Part No and EAN-13 on multi-barcode hardware boxes", () => {
    const ranked = rankDetectedCodes([
      { value: "4710483941733", kind: classifyBarcodeValue("4710483941733", "EAN13"), source: "barcode", format: "EAN13" },
      { value: "90-GA3YZZ-00UANF", kind: classifyBarcodeValue("90-GA3YZZ-00UANF", "Code128"), source: "barcode", format: "Code128" },
      { value: "FCFVWA000123", kind: classifyBarcodeValue("FCFVWA000123", "Code128"), source: "barcode", format: "Code128" }
    ]);
    assert.equal(ranked[0]?.value, "FCFVWA000123");
    assert.equal(ranked[0]?.kind, "serial");
    assert.equal(ranked[1]?.value, "90-GA3YZZ-00UANF");
    assert.equal(ranked[1]?.kind, "part");
    assert.equal(ranked[2]?.value, "4710483941733");
    assert.equal(ranked[2]?.kind, "ean");
  });

  it("rejoins split hyphenated store serials like MAS-261217 - 0001 without dropping the suffix", () => {
    const list = extractHardwareSerials("MAS\nMAS-261217 - 0001\n");
    assert.equal(list[0]?.value, "MAS-261217-0001");
    assert.equal(list[0]?.kind, "serial");
  });
});
