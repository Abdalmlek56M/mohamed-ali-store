/**
 * Pure rules for normalizing serial numbers / barcodes from USB HID scanners and camera scanners.
 * Handles the #1 real-world shop issue in Egypt: Windows keyboard set to Arabic while scanning English barcodes.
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

/** Standard 1D & 2D barcode formats used on PC hardware boxes (GPUs, motherboards, RAM, SSDs, CPUs). */
export const SUPPORTED_BARCODE_FORMATS = [
  "code_128",
  "code_39",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "itf",
  "qr_code",
  "data_matrix",
  "codabar"
] as const;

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
