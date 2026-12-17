/**
 * Pure TypeScript ISO/IEC 15417 Code 128B barcode encoder for printable serial stickers.
 * Produces deterministic bar geometry for crisp black-on-white SVG rendering — readable by
 * every 1D laser gun, 2D imager, and smartphone camera scanner with zero font dependencies.
 */

// Standard Code 128 bar/space module width patterns (indices 0..106).
// Each pattern except 106 (Stop, 7 widths = 13 modules) has 6 alternating bar/space widths summing to 11 modules.
const CODE128_PATTERNS: readonly string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112"
];

const START_B = 104;
const STOP = 106;
const QUIET_ZONE_MODULES = 10;

export interface BarcodeBar {
  x: number;
  width: number;
}

export interface EncodedBarcode {
  /** Normalized ASCII value encoded into Code 128B. */
  value: string;
  /** Total horizontal width in barcode modules (including left & right quiet zones). */
  totalModules: number;
  /** Black bar rectangles in module coordinates. */
  bars: BarcodeBar[];
}

/** Strips non-printable ASCII characters so Code 128B encoding always produces valid bars. */
export function sanitizeBarcodeText(raw: string): string {
  return raw
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .slice(0, 48);
}

/**
 * Encodes printable ASCII text (serial number or store code) into Code 128B bar geometry.
 * Returns `null` when no printable ASCII characters remain.
 */
export function encodeCode128B(raw: string): EncodedBarcode | null {
  const value = sanitizeBarcodeText(raw);
  if (value.length === 0) return null;

  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i) - 32;
    codes.push(code);
    checksum += code * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP);

  const bars: BarcodeBar[] = [];
  let cursor = QUIET_ZONE_MODULES;

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    if (!pattern) continue;
    for (let i = 0; i < pattern.length; i++) {
      const width = Number(pattern[i]);
      if (i % 2 === 0) {
        bars.push({ x: cursor, width });
      }
      cursor += width;
    }
  }

  return {
    value,
    totalModules: cursor + QUIET_ZONE_MODULES,
    bars
  };
}

/**
 * Generates a short, scannable internal serial code for parts without a factory barcode (e.g. used GPU screw seals).
 * - When an item code exists (e.g. `MA-0042`), produces `MA-0042-01`, `MA-0042-02`, ...
 * - Otherwise produces `MAS-YYMMDD-XXXX`.
 */
export function generateStoreSerialCode(itemCode?: string | null, unitNumber?: number, now: Date = new Date()): string {
  const cleanCode = itemCode ? sanitizeBarcodeText(itemCode).toUpperCase().replace(/\s+/g, "-") : "";
  if (cleanCode) {
    const suffix = unitNumber != null && unitNumber > 0
      ? String(unitNumber).padStart(2, "0")
      : String(Math.floor(1000 + Math.random() * 9000));
    return `${cleanCode}-${suffix}`;
  }
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const rand = unitNumber != null && unitNumber > 0
    ? String(unitNumber).padStart(4, "0")
    : String(Math.floor(1000 + Math.random() * 9000));
  return `MAS-${yy}${mm}${dd}-${rand}`;
}
