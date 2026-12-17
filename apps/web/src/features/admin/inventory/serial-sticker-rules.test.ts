import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildStickerPrintHtml, expandStickers, STICKER_SIZES } from "./serial-sticker-rules.ts";

describe("serial-sticker-rules", () => {
  it("expands sticker entries by copies and skips blank serials", () => {
    const expanded = expandStickers([
      { serial: "MA-0042-01", copies: 3, code: "MA-0042" },
      { serial: "   ", copies: 5 },
      { serial: "SN-9981", copies: 2 }
    ]);
    assert.equal(expanded.length, 5);
    assert.equal(expanded[0]?.serial, "MA-0042-01");
    assert.equal(expanded[4]?.serial, "SN-9981");
  });

  it("caps total stickers at 200 to prevent accidental print floods", () => {
    const expanded = expandStickers([
      { serial: "A-1", copies: 100 },
      { serial: "A-2", copies: 100 },
      { serial: "A-3", copies: 50 }
    ]);
    assert.equal(expanded.length, 200);
  });

  it("builds millimeter-accurate thermal roll HTML for GPU screw stickers (25x15mm) with QR default and geometricPrecision", () => {
    const html = buildStickerPrintHtml([{ serial: "MA-0042-01", code: "MA-0042" }], "small", "thermal");
    assert.ok(html.includes("@page { size: 25mm 15mm; margin: 0; }"));
    assert.ok(html.includes("<svg"));
    assert.ok(html.includes("sticker-qr"));
    assert.ok(!html.includes("crispEdges"));
    assert.ok(html.includes("MA-0042-01"));
    assert.equal(STICKER_SIZES.small.widthMm, 25);
    assert.equal(STICKER_SIZES.standard.widthMm, 40);
  });

  it("builds A4 grid sticker HTML with Code 128 Auto, dashed cut guides and escapes HTML characters", () => {
    const html = buildStickerPrintHtml([{ serial: "SN<1>", modelName: "RTX 4070 & Super" }], "standard", "a4", "code128");
    assert.ok(html.includes("@page { size: A4 portrait; margin: 8mm; }"));
    assert.ok(html.includes("geometricPrecision"));
    assert.ok(!html.includes("crispEdges"));
    assert.ok(html.includes("SN&lt;1&gt;"));
    assert.ok(html.includes("RTX 4070 &amp; Super"));
  });
});
