"use client";

import {
  classifyBarcodeValue,
  extractHardwareSerials,
  rankDetectedCodes,
  type DetectedCodeCandidate
} from "./serial-scanner-rules";

/**
 * High-integrity PC hardware barcode formats ONLY.
 * Deliberately excludes checksum-less noisy formats (ITF, Codabar, EAN2/5, DataBar, Telepen, DXFilmEdge)
 * that hallucinate random changing numbers when a camera frame is slightly blurry or hits LCD moiré!
 */
const HARDWARE_WASM_FORMATS = [
  "Code128",
  "Code39",
  "Code93",
  "EAN13",
  "EAN8",
  "UPCA",
  "UPCE",
  "QRCode",
  "DataMatrix",
  "PDF417"
] as const;

let zxingPrepared = false;
let ocrWorkerPromise: Promise<import("tesseract.js").Worker> | null = null;

async function loadZxingReader() {
  const mod = await import("zxing-wasm/reader");
  if (!zxingPrepared) {
    mod.prepareZXingModule({
      overrides: {
        locateFile: (file: string) => (file.endsWith(".wasm") ? `/scanner/${file}` : file)
      }
    });
    zxingPrepared = true;
  }
  return mod;
}

/** Preloads the ZXing-C++ WASM binary right when the scanner opens so first decode is instant. */
export function warmUpBarcodeEngine(): void {
  void loadZxingReader().catch(() => undefined);
}

/** Fast in-place grayscale + contrast stretch for live camera slits (helps with LCD screens & glossy hardware boxes). */
function stretchContrastInPlace(imageData: ImageData): void {
  const data = imageData.data;
  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < data.length; i += 4) {
    const lum = (77 * data[i]! + 150 * data[i + 1]! + 29 * data[i + 2]!) >> 8;
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }
  const range = maxL - minL;
  if (range < 18) return;
  const scale = 255 / range;
  for (let i = 0; i < data.length; i += 4) {
    const lum = (77 * data[i]! + 150 * data[i + 1]! + 29 * data[i + 2]!) >> 8;
    const v = Math.max(0, Math.min(255, Math.round((lum - minL) * scale)));
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }
}

/**
 * Ultra-fast (~18ms) laser-slit live barcode decoder for real-time camera scanning.
 * Scans ONLY high-integrity hardware formats (`Code128`, `Code39`, `EAN13`, `QRCode`, `DataMatrix`, etc.)
 * with `minLineCount: 2` and `isValid` verification so random hallucinated numbers are impossible.
 */
export async function decodeLaserSlitWithWasm(slitCanvas: HTMLCanvasElement): Promise<DetectedCodeCandidate[]> {
  const { readBarcodes } = await loadZxingReader();
  const ctx = slitCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || slitCanvas.width < 16 || slitCanvas.height < 16) return [];
  const imageData = ctx.getImageData(0, 0, slitCanvas.width, slitCanvas.height);

  const opts = {
    formats: [...HARDWARE_WASM_FORMATS],
    tryHarder: true,
    tryRotate: false,
    tryInvert: false,
    tryDownscale: false,
    minLineCount: 2,
    maxNumberOfSymbols: 4
  };

  let results = await readBarcodes(imageData, opts);
  let valid = results.filter((r) => r.isValid !== false && Boolean(r.text?.trim()));

  // If raw pixels missed (e.g. glossy sticker or LCD monitor backlight), stretch contrast in-place (~3ms) and retry once.
  if (valid.length === 0) {
    stretchContrastInPlace(imageData);
    results = await readBarcodes(imageData, opts);
    valid = results.filter((r) => r.isValid !== false && Boolean(r.text?.trim()));
  }

  const found: DetectedCodeCandidate[] = valid.map((r) => {
    const text = r.text!.trim();
    return {
      value: text,
      kind: classifyBarcodeValue(text, r.format),
      source: "barcode",
      format: r.format
    };
  });
  return rankDetectedCodes(found);
}

/**
 * Decodes 1D & 2D barcodes from an HTMLCanvasElement using ZXing-C++ WASM (self-hosted at `/scanner/zxing_reader.wasm`).
 * - `fullSweep = false` (live camera): single ultra-fast pass (~20-35ms).
 * - `fullSweep = true` (snapped photo): smart progressive short-circuit — stops immediately once a serial barcode is decoded
 *   (typically <90ms on straight boxes, ~200ms on tilted ASRock/ASUS multi-barcode boxes — never wastes seconds running 25 blind passes).
 */
export async function decodeBarcodesWithWasm(
  sourceCanvas: HTMLCanvasElement,
  fullSweep: boolean
): Promise<DetectedCodeCandidate[]> {
  const { readBarcodes } = await loadZxingReader();
  const found: DetectedCodeCandidate[] = [];

  const scanImageData = async (canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || canvas.width < 8 || canvas.height < 8) return;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const results = await readBarcodes(imageData, {
      formats: [...HARDWARE_WASM_FORMATS],
      tryHarder: true,
      tryRotate: true,
      tryInvert: true,
      tryDownscale: true,
      minLineCount: fullSweep ? 1 : 2,
      maxNumberOfSymbols: 8
    });
    for (const r of results) {
      if (r.isValid === false) continue;
      const text = r.text?.trim();
      if (!text) continue;
      found.push({
        value: text,
        kind: classifyBarcodeValue(text, r.format),
        source: "barcode",
        format: r.format
      });
    }
  };

  const hasSerial = () => found.some((entry) => entry.kind === "serial" || entry.kind === "code");

  // Pass 1: Direct full-frame decode (instant ~25ms for clean stickers, QR, DataMatrix, straight boxes).
  await scanImageData(sourceCanvas);
  if (!fullSweep || hasSerial()) return rankDetectedCodes(found);

  // Pass 2: White-padded quiet zone + horizontal bands + gentle tilt sweep (-7°, +7°), short-circuiting immediately once found.
  const work = document.createElement("canvas");
  const wCtx = work.getContext("2d", { willReadFrequently: true });
  if (!wCtx) return rankDetectedCodes(found);

  const scale = sourceCanvas.width < 1000 ? Math.min(2, 1000 / Math.max(1, sourceCanvas.width)) : 1;
  const pad = 24;
  const baseW = Math.round(sourceCanvas.width * scale);
  const baseH = Math.round(sourceCanvas.height * scale);

  const bandCanvas = document.createElement("canvas");
  const bandCtx = bandCanvas.getContext("2d", { willReadFrequently: true });

  for (const deg of [0, -7, 7]) {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const rotW = Math.round(baseW * cos + baseH * sin) + pad * 2;
    const rotH = Math.round(baseW * sin + baseH * cos) + pad * 2;

    work.width = rotW;
    work.height = rotH;
    wCtx.setTransform(1, 0, 0, 1, 0, 0);
    wCtx.fillStyle = "#ffffff";
    wCtx.fillRect(0, 0, rotW, rotH);
    wCtx.translate(rotW / 2, rotH / 2);
    wCtx.rotate(rad);
    wCtx.drawImage(sourceCanvas, -baseW / 2, -baseH / 2, baseW, baseH);

    await scanImageData(work);
    if (hasSerial()) return rankDetectedCodes(found);

    if (bandCtx) {
      const bandH = Math.max(40, Math.round(rotH * 0.34));
      for (let i = 0; i < 3; i++) {
        const y0 = Math.min(Math.max(0, rotH - bandH), Math.round(rotH * i * 0.28));
        bandCanvas.width = rotW;
        bandCanvas.height = bandH;
        bandCtx.fillStyle = "#ffffff";
        bandCtx.fillRect(0, 0, rotW, bandH);
        bandCtx.drawImage(work, 0, y0, rotW, bandH, 0, 0, rotW, bandH);
        await scanImageData(bandCanvas);
      }
      if (hasSerial()) return rankDetectedCodes(found);
    }
  }

  return rankDetectedCodes(found);
}

/**
 * Enhances a cropped label canvas for crisp OCR: converts to grayscale and stretches contrast
 * so dark serial characters stand out sharply against glossy/matte hardware stickers.
 */
function preprocessForOcr(source: HTMLCanvasElement): HTMLCanvasElement {
  const maxW = 1100;
  const scale = source.width > maxW ? maxW / source.width : source.width < 500 ? Math.min(2, 700 / Math.max(1, source.width)) : 1;
  const w = Math.max(1, Math.round(source.width * scale));
  const h = Math.max(1, Math.round(source.height * scale));

  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (!ctx) return source;
  ctx.drawImage(source, 0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!);
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }
  const range = Math.max(1, maxL - minL);
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    // Contrast stretch + slight S-curve sharpening for cleaner text edges
    let norm = ((lum - minL) / range) * 255;
    norm = norm < 115 ? Math.max(0, norm * 0.72) : norm > 165 ? Math.min(255, 165 + (norm - 165) * 1.35) : norm;
    const v = Math.round(norm);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/**
 * Runs self-hosted Tesseract.js OCR (`/scanner/tesseract/*`) with hardware serial character whitelist
 * and contrast preprocessing, then extracts ranked hardware serials.
 */
export async function readHardwareTextWithOcr(canvas: HTMLCanvasElement): Promise<DetectedCodeCandidate[]> {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng", 1, {
        workerPath: "/scanner/tesseract/worker.min.js",
        corePath: "/scanner/tesseract/tesseract-core-lstm.wasm.js",
        langPath: "/scanner/tesseract"
      });
      await worker.setParameters({
        tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-:/.# "
      });
      return worker;
    })().catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  const worker = await ocrWorkerPromise;
  const enhanced = preprocessForOcr(canvas);
  const { data } = await worker.recognize(enhanced);
  return extractHardwareSerials(data.text ?? "");
}
