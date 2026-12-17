"use client";

import {
  classifyBarcodeValue,
  extractHardwareSerials,
  rankDetectedCodes,
  type DetectedCodeCandidate
} from "./serial-scanner-rules";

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

/**
 * Decodes 1D & 2D barcodes from an HTMLCanvasElement using ZXing-C++ WASM (self-hosted at `/scanner/zxing_reader.wasm`).
 * - `fullSweep = false` (live video): fast single-frame decode (<30ms), detects multiple barcodes at once.
 * - `fullSweep = true` (snapped photo): upscales small images, adds white quiet-zone padding, and sweeps horizontal
 *   bands across small tilt angles (`0°`, `-7°`, `+7°`, `-12°`, `+12°`) to catch tilted & stacked PC hardware box labels.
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
      tryHarder: true,
      tryRotate: true,
      tryInvert: true,
      tryDownscale: true,
      maxNumberOfSymbols: 10
    });
    for (const r of results) {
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

  // Pass 1: Direct full-frame decode (catches clean horizontal/vertical/QR/DataMatrix labels immediately).
  await scanImageData(sourceCanvas);
  if (!fullSweep) return rankDetectedCodes(found);

  // Pass 2 (Photo sweep): Upscale low-res images + add quiet-zone padding + sweep tilted bands like a laser scanner.
  const work = document.createElement("canvas");
  const wCtx = work.getContext("2d", { willReadFrequently: true });
  if (!wCtx) return rankDetectedCodes(found);

  const scale = sourceCanvas.width < 1100 ? Math.min(2, 1100 / Math.max(1, sourceCanvas.width)) : 1;
  const pad = 28;
  const baseW = Math.round(sourceCanvas.width * scale);
  const baseH = Math.round(sourceCanvas.height * scale);

  const angles = [0, -7, 7, -12, 12];
  const bandCanvas = document.createElement("canvas");
  const bandCtx = bandCanvas.getContext("2d", { willReadFrequently: true });

  for (const deg of angles) {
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

    if (deg !== 0) {
      await scanImageData(work);
    }

    // Slice into 4 overlapping horizontal bands so stacked box barcodes never interfere with each other.
    if (bandCtx) {
      const bandH = Math.max(40, Math.round(rotH * 0.32));
      for (let i = 0; i < 4; i++) {
        const y0 = Math.min(Math.max(0, rotH - bandH), Math.round(rotH * i * 0.22));
        bandCanvas.width = rotW;
        bandCanvas.height = bandH;
        bandCtx.fillStyle = "#ffffff";
        bandCtx.fillRect(0, 0, rotW, bandH);
        bandCtx.drawImage(work, 0, y0, rotW, bandH, 0, 0, rotW, bandH);
        await scanImageData(bandCanvas);
      }
    }
  }

  return rankDetectedCodes(found);
}

/**
 * Runs self-hosted Tesseract.js OCR (`/scanner/tesseract/*`) on a canvas and extracts ranked hardware serials.
 * Works on plain printed text (Intel/AMD tray CPUs, GPU backplates, RAM stickers, worn box labels) with zero barcode.
 */
export async function readHardwareTextWithOcr(canvas: HTMLCanvasElement): Promise<DetectedCodeCandidate[]> {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      const { createWorker } = await import("tesseract.js");
      return createWorker("eng", 1, {
        workerPath: "/scanner/tesseract/worker.min.js",
        corePath: "/scanner/tesseract/tesseract-core-lstm.wasm.js",
        langPath: "/scanner/tesseract"
      });
    })().catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  const worker = await ocrWorkerPromise;
  const { data } = await worker.recognize(canvas);
  return extractHardwareSerials(data.text ?? "");
}
