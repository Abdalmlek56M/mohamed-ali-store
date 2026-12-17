import QRCode from "qrcode";
import { encodeCode128Auto, sanitizeBarcodeText } from "../../../lib/barcode-code128.ts";

export type StickerSizeKey = "small" | "standard";
export type StickerMediaKey = "thermal" | "a4";
export type StickerCodeType = "qr" | "code128";

export interface StickerSizeSpec {
  key: StickerSizeKey;
  widthMm: number;
  heightMm: number;
  barcodeHeightMm: number;
  fontSizePt: number;
  brandFontPt: number;
  showModelLine: boolean;
}

export const STICKER_SIZES: Record<StickerSizeKey, StickerSizeSpec> = {
  /** Ultra-compact 25x15mm sticker sized for GPU backplates and warranty screw seals. */
  small: {
    key: "small",
    widthMm: 25,
    heightMm: 15,
    barcodeHeightMm: 6.2,
    fontSizePt: 5.8,
    brandFontPt: 4.5,
    showModelLine: false
  },
  /** Compact 40x20mm sticker sized for components, trays, and hardware boxes. */
  standard: {
    key: "standard",
    widthMm: 40,
    heightMm: 20,
    barcodeHeightMm: 8.5,
    fontSizePt: 7.2,
    brandFontPt: 5.5,
    showModelLine: true
  }
};

export interface StickerEntry {
  serial: string;
  code?: string | null;
  modelName?: string | null;
  copies: number;
}

export interface ExpandedSticker {
  serial: string;
  code?: string | null;
  modelName?: string | null;
}

/** Expands entries by copy count (clamped 1..100 per entry, max 200 total) and skips empty/invalid ASCII serials. */
export function expandStickers(entries: readonly StickerEntry[]): ExpandedSticker[] {
  const out: ExpandedSticker[] = [];
  for (const entry of entries) {
    const clean = sanitizeBarcodeText(entry.serial);
    if (!clean) continue;
    const copies = Math.max(1, Math.min(100, Math.floor(entry.copies || 1)));
    for (let i = 0; i < copies; i++) {
      if (out.length >= 200) return out;
      out.push({ serial: clean, code: entry.code ?? null, modelName: entry.modelName ?? null });
    }
  }
  return out;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Renders a pure black-on-white Code 128 Auto vector SVG string for print/preview (geometricPrecision prevents bar fusion). */
export function renderBarcodeSvgMarkup(serial: string): string {
  const encoded = encodeCode128Auto(serial);
  if (!encoded) return "";
  const rects = encoded.bars
    .map((bar) => `<rect x="${bar.x}" y="0" width="${bar.width}" height="40" fill="#000"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${encoded.totalModules} 40" preserveAspectRatio="none" shape-rendering="geometricPrecision" class="bars"><rect width="${encoded.totalModules}" height="40" fill="#fff"/>${rects}</svg>`;
}

/** Builds a compact vector QR path + viewBox synchronously so small 25x15mm GPU screw seals scan instantaneously on any phone or 2D scanner. */
export function buildQrSvgData(serial: string): { viewBoxSize: number; path: string } | null {
  const clean = sanitizeBarcodeText(serial);
  if (!clean) return null;
  const qr = QRCode.create(clean, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const quiet = 2;
  let path = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (qr.modules.get(r, c)) {
        path += `M${c + quiet} ${r + quiet}h1v1h-1z`;
      }
    }
  }
  return { viewBoxSize: size + quiet * 2, path };
}

/** Renders a crisp black-on-white QR Code vector SVG string for print/preview. */
export function renderQrSvgMarkup(serial: string): string {
  const data = buildQrSvgData(serial);
  if (!data) return "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${data.viewBoxSize} ${data.viewBoxSize}" shape-rendering="geometricPrecision" class="qr"><rect width="${data.viewBoxSize}" height="${data.viewBoxSize}" fill="#fff"/><path d="${data.path}" fill="#000"/></svg>`;
}

/**
 * Generates a self-contained, millimeter-accurate pure B&W HTML document for printing adhesive stickers
 * on either a thermal barcode roll printer (1 sticker per label page) or a standard A4 adhesive sheet.
 */
export function buildStickerPrintHtml(
  stickers: readonly ExpandedSticker[],
  sizeKey: StickerSizeKey,
  media: StickerMediaKey,
  codeType: StickerCodeType = sizeKey === "small" ? "qr" : "code128"
): string {
  const spec = STICKER_SIZES[sizeKey];
  const isThermal = media === "thermal";
  const isQr = codeType === "qr";
  const pageRule = isThermal
    ? `@page { size: ${spec.widthMm}mm ${spec.heightMm}mm; margin: 0; }`
    : `@page { size: A4 portrait; margin: 8mm; }`;

  const cards = stickers
    .map((sticker) => {
      const header = spec.key === "small" ? "MAS" : "MOHAMED ALI STORE";
      const meta = spec.showModelLine
        ? [sticker.code, sticker.modelName].filter(Boolean).join(" · ").slice(0, 32)
        : "";
      if (isQr) {
        const qrSvg = renderQrSvgMarkup(sticker.serial);
        return `<div class="sticker sticker-qr">
          <div class="qr-box">${qrSvg}</div>
          <div class="qr-info">
            <div class="brand">${escapeHtml(header)}</div>
            <div class="serial">${escapeHtml(sticker.serial)}</div>
            ${meta ? `<div class="meta-line">${escapeHtml(meta)}</div>` : ""}
          </div>
        </div>`;
      }
      const svg = renderBarcodeSvgMarkup(sticker.serial);
      return `<div class="sticker">
        <div class="brand">${escapeHtml(header)}${meta ? `<span class="meta"> · ${escapeHtml(meta)}</span>` : ""}</div>
        <div class="barcode">${svg}</div>
        <div class="serial">${escapeHtml(sticker.serial)}</div>
      </div>`;
    })
    .join("\n");

  const qrSizeMm = spec.key === "small" ? 12.2 : 16.5;

  return `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8" />
<title>Serial Stickers — Mohamed Ali Computer Store</title>
<style>
  ${pageRule}
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
  .sheet {
    ${isThermal ? "display: block;" : "display: flex; flex-wrap: wrap; gap: 2mm; align-content: flex-start;"}
  }
  .sticker {
    width: ${spec.widthMm}mm;
    height: ${spec.heightMm}mm;
    padding: ${spec.key === "small" ? "0.9mm 1.2mm" : "1.2mm 1.8mm"};
    background: #fff;
    color: #000;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    overflow: hidden;
    ${isThermal ? "page-break-after: always; break-after: page;" : "border: 0.2mm dashed #cbd5e1; border-radius: 1mm; break-inside: avoid;"}
  }
  .sticker-qr {
    flex-direction: row;
    align-items: center;
    justify-content: flex-start;
    gap: ${spec.key === "small" ? "1.1mm" : "1.8mm"};
    padding: ${spec.key === "small" ? "0.8mm 1mm" : "1.2mm 1.6mm"};
  }
  ${isThermal ? ".sticker:last-child { page-break-after: auto; break-after: auto; }" : ""}
  .qr-box {
    width: ${qrSizeMm}mm;
    height: ${qrSizeMm}mm;
    flex: 0 0 ${qrSizeMm}mm;
  }
  .qr { width: 100%; height: 100%; display: block; }
  .qr-info {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 0.6mm;
  }
  .sticker-qr .brand, .sticker-qr .serial { text-align: left; }
  .sticker-qr .serial { white-space: normal; word-break: break-all; line-height: 1.15; font-size: ${spec.key === "small" ? "5.2" : "6.8"}pt; }
  .meta-line { font-family: system-ui, -apple-system, sans-serif; font-size: 4.8pt; font-weight: 600; color: #111; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%; }
  .brand {
    width: 100%;
    text-align: center;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: ${spec.brandFontPt}pt;
    font-weight: 800;
    letter-spacing: 0.04em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 1.1;
  }
  .meta { font-weight: 600; }
  .barcode {
    width: 100%;
    height: ${spec.barcodeHeightMm}mm;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .bars {
    width: 100%;
    height: 100%;
    display: block;
  }
  .serial {
    width: 100%;
    text-align: center;
    font-size: ${spec.fontSizePt}pt;
    font-weight: 700;
    letter-spacing: 0.03em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 1.1;
  }
</style>
</head>
<body>
  <div class="sheet">${cards}</div>
</body>
</html>`;
}
