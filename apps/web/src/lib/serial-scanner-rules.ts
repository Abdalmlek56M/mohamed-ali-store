/**
 * Pure rules for normalizing serial numbers / barcodes from USB HID scanners, camera scanners, and OCR text.
 * Handles:
 * 1. Windows keyboard set to Arabic while scanning English barcodes.
 * 2. Classifying multi-barcode PC hardware box stickers (Serial No vs Part No vs EAN/UPC).
 * 3. Extracting serial numbers from plain printed text (OCR) on CPUs, GPUs, motherboards, RAM, and boxes.
 */

const ARABIC_TO_QWERTY: Record<string, string> = {
  // Row 1 (QWERTYUIOP)
  "ض": "Q", "ص": "W", "ث": "E", "ق": "R", "ف": "T",
  "غ": "Y", "ع": "U", "ه": "I", "خ": "O", "ح": "P",
  // Row 2 (ASDFGHJKL)
  "ش": "A", "س": "S", "ي": "D", "ب": "F", "ل": "G",
  "ا": "H", "أ": "H", "إ": "H", "آ": "H", "ت": "J", "ن": "K", "م": "L",
  // Row 3 (ZXCVBNM)
  "ئ": "Z", "ء": "X", "ؤ": "C", "ر": "V", "ى": "N", "ة": "M",
  // Common punctuation keys
  "و": ",", "ز": ".", "ظ": "/", "ك": ";", "ط": "'", "ج": "[", "د": "]",
  // Arabic-Indic & Persian digits
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9"
};

/** High-integrity 1D & 2D barcode formats used on PC hardware boxes (excludes checksum-less ITF/Codabar to prevent false reads). */
export const SUPPORTED_BARCODE_FORMATS = [
  "code_128",
  "code_39",
  "code_93",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "qr_code",
  "data_matrix",
  "pdf417"
] as const;

export type DetectedCodeKind = "serial" | "part" | "ean" | "code";

export interface DetectedCodeCandidate {
  value: string;
  kind: DetectedCodeKind;
  source: "barcode" | "ocr";
  format?: string;
}

/**
 * Normalizes a scanned or typed serial/barcode:
 * - Strips CR/LF/control chars and outer whitespace
 * - Converts Arabic-Indic / Persian numerals to Western digits
 * - Converts Arabic QWERTY-mapped characters (when a USB scanner fires while Windows is on Arabic layout)
 */
export function normalizeScannedSerial(raw: string): string {
  // First handle the two-character Arabic ligature "لا" (typed by the B key on Arabic layout).
  const cleaned = raw.replace(/[\r\n\t\x00-\x1F\x7F]+/g, "").trim().replace(/لا|لأ|لإ|لآ/g, "B");
  let out = "";
  for (const ch of cleaned) {
    out += ARABIC_TO_QWERTY[ch] ?? ch;
  }
  return out;
}

const KIND_PRIORITY: Record<DetectedCodeKind, number> = {
  serial: 0,
  code: 1,
  part: 2,
  ean: 3
};

/** Classifies a single barcode value from a multi-barcode hardware box label (Serial No vs Part No vs EAN/UPC). */
export function classifyBarcodeValue(value: string, format?: string): DetectedCodeKind {
  const clean = value.trim();
  const fmt = (format ?? "").toLowerCase();
  if (fmt.includes("ean") || fmt.includes("upc") || (/^\d{12,14}$/.test(clean) && !clean.startsWith("00"))) {
    return "ean";
  }
  // Common PC motherboard/GPU part number patterns (ASUS/ASRock 90-xxx / 90MB / 90YV, MSI 911-xxx, Gigabyte GV-xxx)
  if (/^(90-|90MB|90YV|90DD|90IG|911-|912-|GV-|GA-)/i.test(clean)) {
    return "part";
  }
  return "serial";
}

/** Deduplicates and prioritizes multiple barcodes detected on one hardware box so Serial No comes first. */
export function rankDetectedCodes(candidates: readonly DetectedCodeCandidate[]): DetectedCodeCandidate[] {
  const bestByValue = new Map<string, DetectedCodeCandidate>();
  for (const entry of candidates) {
    const clean = normalizeScannedSerial(entry.value).replace(/^[:.#\-]+|[:.#\-]+$/g, "");
    if (clean.length < 4 || clean.length > 48) continue;
    const key = clean.toUpperCase();
    const normalized: DetectedCodeCandidate = { ...entry, value: clean };
    const existing = bestByValue.get(key);
    if (!existing) {
      bestByValue.set(key, normalized);
      continue;
    }
    // Prefer higher-priority kind, and prefer exact barcode over OCR when kind ties.
    const existingRank = KIND_PRIORITY[existing.kind] * 2 + (existing.source === "barcode" ? 0 : 1);
    const nextRank = KIND_PRIORITY[normalized.kind] * 2 + (normalized.source === "barcode" ? 0 : 1);
    if (nextRank < existingRank) bestByValue.set(key, normalized);
  }
  return [...bestByValue.values()].sort((a, b) => {
    const ka = KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind];
    if (ka !== 0) return ka;
    if (a.source !== b.source) return a.source === "barcode" ? -1 : 1;
    return b.value.length - a.value.length;
  });
}

const OCR_NOISE_WORDS = new Set([
  "SERIAL", "PART", "MODEL", "CHINA", "MADE", "WARNING", "CANCER", "CALIFORNIA",
  "DIMENSION", "CHECK", "EXTREME", "RAMPAGE", "ASROCK", "ASUS", "GIGABYTE", "NVIDIA",
  "INTEL", "CORSAIR", "SAMSUNG", "KINGSTON", "THERMALTAKE", "REPRODUCTIVE", "HARM"
]);

/**
 * Extracts likely hardware serial numbers, part numbers, and standalone alphanumeric codes from raw OCR text.
 * Handles real-world PC hardware box stickers (ASUS, ASRock, MSI, Gigabyte, Intel, AMD, Corsair, Kingston, etc.)
 * including slightly clipped labels like `erial NO: FCFVWA000123`.
 */
export function extractHardwareSerials(ocrText: string): DetectedCodeCandidate[] {
  const found: DetectedCodeCandidate[] = [];
  const lines = ocrText
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[—–]/g, "-").replace(/[|[\]{}©™®]/g, " ").trim())
    .filter(Boolean);

  // 1. Explicitly labeled Serial No / S/N / SN (also tolerates clipped "erial No:" and spaces around hyphens)
  const serialLabelRe = /(?:(?:^|\b)s(?:erial)?\s*(?:no\.?|num(?:ber)?|#)?|(?:^|\b)s\s*\/\s*n|(?:^|\b)sn|(?:^|\b)erial\s*no\.?)\s*[:.#\-]?\s*([A-Z0-9][A-Z0-9\-\s]{4,32})/i;
  // 2. Explicitly labeled Part No / P/N (allows spaces around hyphens like "90MB0JG0 - M0XCN0")
  const partLabelRe = /(?:(?:^|\b)p(?:art)?\s*(?:no\.?|num(?:ber)?|#)?|(?:^|\b)p\s*\/\s*n|(?:^|\b)pn)\s*[:.#\-]?\s*([A-Z0-9][A-Z0-9\-\s]{4,32})/i;

  for (const rawLine of lines) {
    // Rejoin hyphenated codes that OCR split with spaces (e.g. "MAS-261217 - 0001" -> "MAS-261217-0001")
    const line = rawLine.replace(/([A-Z0-9])\s*-\s*([A-Z0-9])/gi, "$1-$2");

    const sMatch = serialLabelRe.exec(line);
    if (sMatch?.[1]) {
      const value = sMatch[1].trim().split(/\s+/)[0]?.replace(/-+$/, "").toUpperCase() ?? "";
      if (/[0-9]/.test(value) && value.length >= 5) {
        found.push({ value, kind: "serial", source: "ocr" });
      }
    }

    const pMatch = partLabelRe.exec(line);
    if (pMatch?.[1]) {
      const compact = pMatch[1].trim().split(/\s+/)[0]?.replace(/-+$/, "").toUpperCase() ?? "";
      if (/[0-9]/.test(compact) && compact.length >= 6) {
        found.push({ value: compact, kind: "part", source: "ocr" });
      }
    }
  }

  // 3. Standalone alphanumeric serial-like tokens (must contain BOTH letters and digits, >= 6 chars)
  const tokenRe = /\b[A-Z0-9][A-Z0-9\-]{5,28}\b/gi;
  for (const rawLine of lines) {
    const line = rawLine.replace(/([A-Z0-9])\s*-\s*([A-Z0-9])/gi, "$1-$2");
    const matches = line.match(tokenRe) ?? [];
    for (const rawToken of matches) {
      const token = rawToken.replace(/^-+|-+$/g, "").toUpperCase();
      if (token.length < 6 || OCR_NOISE_WORDS.has(token)) continue;
      const hasLetter = /[A-Z]/.test(token);
      const hasDigit = /[0-9]/.test(token);
      // Skip dimension specs like 404x217x99mm, weights like 1550G, or URLs
      if (/^\d+(MM|CM|KG|G|W|HZ|MHZ|GHZ|GB|TB|MB|V|A)$/i.test(token)) continue;
      // Recognize Mohamed Ali internal store codes (MAS-xxxxxx-xxxx, MA-xxxx-xx) as top-priority serials!
      if (/^(MAS|MA)-[A-Z0-9\-]{4,}$/i.test(token)) {
        found.push({ value: token, kind: "serial", source: "ocr" });
        continue;
      }
      if (hasLetter && hasDigit) {
        const kind = classifyBarcodeValue(token);
        found.push({ value: token, kind: kind === "part" ? "part" : "code", source: "ocr" });
      } else if (/^\d{12,14}$/.test(token)) {
        found.push({ value: token, kind: "ean", source: "ocr" });
      }
    }
  }

  return rankDetectedCodes(found);
}
