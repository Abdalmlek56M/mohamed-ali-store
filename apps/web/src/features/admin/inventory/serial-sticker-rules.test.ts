import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canPrintStickers, buildStickerPrintHtml, expandStickers, STICKER_SIZES } from "./serial-sticker-rules.ts";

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

  it("builds millimeter-accurate thermal roll HTML for compact serial labels (25x15mm) with QR default and geometricPrecision", () => {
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

it("prints a 15×8 mm vector seal without a barcode, safely isolating the last six characters", () => {
  const html = buildStickerPrintHtml([{ serial: "PREFIX78<>&X" }], "seal", "thermal");
  assert.match(html, /size: 15mm 8mm/);
  assert.ok(html.includes("78&lt;&gt;&amp;X"));
  assert.ok(!html.includes("PREFIX") && !html.includes('class="bars"') && !html.includes('class="qr"'));
  assert.equal(buildStickerPrintHtml([{ serial: "123" }], "seal", "a4").includes("size: A4 portrait"), true);
});

it("does not print a partial batch or silently truncate a serial", () => {
  for (const serial of ["", "a".repeat(49), "A字2"]) assert.equal(canPrintStickers([{ serial, copies: 1 }]), false);
  assert.equal(canPrintStickers([{ serial: "x", copies: 1.5 }]), false);
  assert.equal(canPrintStickers(Array(3).fill({ serial: "TEST", copies: 100 })), false);
  assert.equal(canPrintStickers([{ serial: "012345", copies: 2 }]), true);
});

it("preserves the full purchase serial for seals while keeping scannable labels capped at 48", () => {
  for (const length of [49, 64]) {
    const serial = "A".repeat(length - 6) + "Z<>&42";
    const entries = [{ serial, copies: 2 }];
    const expanded = expandStickers(entries, "seal");
    assert.equal(canPrintStickers(entries, "seal"), true);
    assert.deepEqual(expanded.map(sticker => sticker.serial), [serial, serial]);
    assert.equal(buildStickerPrintHtml(expanded, "seal", "thermal").match(/Z&lt;&gt;&amp;42/g)?.length, 2);
    for (const size of ["small", "standard"] as const) {
      assert.equal(canPrintStickers(entries, size), false);
      assert.equal(buildStickerPrintHtml(expanded, size, "thermal"), "");
    }
  }
  assert.equal(canPrintStickers([{ serial: "A".repeat(48), copies: 1 }], "small"), true);
});

it("blocks seals for unsafe serials and invalid whole-batch counts", () => {
  for (const serial of ["", "A".repeat(65), "A字2", "A\u0000B"]) {
    assert.equal(canPrintStickers([{ serial: "VALID", copies: 1 }, { serial, copies: 1 }], "seal"), false);
    assert.equal(buildStickerPrintHtml([{ serial: "VALID" }, { serial }], "seal", "a4"), "");
  }
  assert.equal(canPrintStickers([{ serial: "VALID", copies: 1.5 }], "seal"), false);
  assert.equal(canPrintStickers(Array(3).fill({ serial: "VALID", copies: 100 }), "seal"), false);
});
