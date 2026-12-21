/**
 * Executive PDF & spreadsheet report helpers: CSV parser, column label mapping,
 * numeric total aggregation, status badge tone recognition, and locale formatting.
 * Pure, so it is tested.
 */
import { listSeparator } from "../../../lib/format.ts";

export interface ExportSheet {
  columns: string[];
  rows: string[][];
}

export interface SheetTotal {
  columnIndex: number;
  column: string;
  sum: number;
  count: number;
  isMoney: boolean;
}

export type PrintStatusTone = "success" | "warning" | "danger" | "info" | "neutral";

/** RFC 4180 CSV as the server writes it (UTF-8 with a byte-order mark, quoted cells, CRLF rows); the first row is the header. */
export function parseCsv(text: string): ExportSheet {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (quoted) {
      if (char === '"' && body[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && body[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) rows.push([...row, cell]);
  const [columns = [], ...rest] = rows;
  // The CSV guards formula-like text with a leading apostrophe for spreadsheets; a printed page does not need it.
  return { columns, rows: rest.map((cells) => cells.map((value) => (/^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value))) };
}

/** The message key of a server column name: "price with board" → "priceWithBoard", "trade-in" → "tradeIn". */
export function columnKey(column: string): string {
  return column.trim().toLowerCase().replace(/[\s-]+(\w)/g, (_, letter: string) => letter.toUpperCase());
}

const INSTANT = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * A cell as staff read it: yes/no in words, dates as day/month/year and the server's 24-hour business time on the 12-hour clock
 * (the server already wrote it in Cairo time, so it is only re-written, never shifted).
 */
export function displayCell(value: string, locale: string, words: { yes: string; no: string }): string {
  if (value === "yes") return words.yes;
  if (value === "no") return words.no;
  const instant = INSTANT.exec(value);
  if (instant) {
    const [, year, month, day, hour, minute] = instant;
    const hours = Number(hour);
    const period = hours < 12 ? (locale === "ar" ? "ص" : "AM") : locale === "ar" ? "م" : "PM";
    return `${day}/${month}/${year}${listSeparator(locale)}${hours % 12 || 12}:${minute} ${period}`;
  }
  const date = DATE.exec(value);
  if (date) return `${date[3]}/${date[2]}/${date[1]}`;
  return value;
}

/** Numbers line up at the end of their column (excludes leading-zero identifiers such as Egyptian phone numbers "010..."). */
export function isNumeric(value: string): boolean {
  if (/^0\d+/.test(value)) return false;
  return /^-?\d+(\.\d+)?$/.test(value);
}

const NON_SUMMABLE = /(^|\b)(id|code|phone|serial|percent|rate|months|version|sku|reference|index)(\b|$)/i;
const MONEY_COL = /(total|amount|price|cost|subtotal|fee|discount|deposit|paid|due|balance|profit|revenue|refund|value|^gross sales$|^store net result$|^general overhead$|direct expenses$|^partner (accrued|recoverable)$)/i;
const COUNT_COL = /(qty|quantity|available|sold|reserved|count|expected|scanned|matched|missing|extra|variance|pieces|units)/i;

/** Whether a column represents a meaningful summable total (money or quantity, not IDs/codes/phones). */
export function isSummableColumn(column: string): boolean {
  const clean = column.trim().toLowerCase();
  if (NON_SUMMABLE.test(clean)) return false;
  return MONEY_COL.test(clean) || COUNT_COL.test(clean);
}

/** Whether a summable column holds an EGP monetary amount rather than a unit count. */
export function isMoneyColumn(column: string): boolean {
  return MONEY_COL.test(column.trim().toLowerCase());
}

/** Computes column totals across all rows for every summable numeric column in a sheet. */
export function computeSheetTotals(sheet: ExportSheet): SheetTotal[] {
  const totals: SheetTotal[] = [];
  for (let colIndex = 0; colIndex < sheet.columns.length; colIndex += 1) {
    const column = sheet.columns[colIndex] ?? "";
    if (!isSummableColumn(column)) continue;
    let sum = 0;
    let count = 0;
    for (const row of sheet.rows) {
      const raw = (row[colIndex] ?? "").trim();
      if (!isNumeric(raw)) continue;
      sum += Number(raw);
      count += 1;
    }
    if (count > 0) {
      totals.push({
        columnIndex: colIndex,
        column,
        sum: Math.round(sum * 100) / 100,
        count,
        isMoney: isMoneyColumn(column)
      });
    }
  }
  return totals;
}

const SUCCESS_STATUSES = new Set([
  "Completed", "Delivered", "Paid", "Approved", "Matched", "Published", "Active", "Succeeded", "Confirmed", "Resolved", "Closed"
]);
const WARNING_STATUSES = new Set([
  "Pending", "Open", "Partial", "PartiallyPaid", "Processing", "Preparing", "Shipped", "InProgress", "Unexpected", "Draft", "Scheduled"
]);
const DANGER_STATUSES = new Set([
  "Cancelled", "Rejected", "Failed", "Void", "Missing", "Unknown", "Damaged", "Refunded", "Expired", "Blocked"
]);
const INFO_STATUSES = new Set(["New", "Used", "Online", "Store", "Pickup", "Delivery", "Warranty"]);

/** Maps known status / enum cell values to a subtle print badge tone (null for regular text). */
export function statusBadgeTone(raw: string): PrintStatusTone | null {
  const value = raw.trim();
  if (!value) return null;
  if (SUCCESS_STATUSES.has(value)) return "success";
  if (WARNING_STATUSES.has(value)) return "warning";
  if (DANGER_STATUSES.has(value)) return "danger";
  if (INFO_STATUSES.has(value)) return "info";
  return null;
}

export type PrintColumnKind = "compact" | "money" | "date" | "status" | "wide";

const COMPACT_COL = /(^|\b)(code|reference|sku|phone|qty|quantity|available|count|pieces|units|expected|scanned|matched|missing|extra|variance|purchase|serial|manual|hidden|blacklisted)(\b|$)/i;
const DATE_COL = /(^|\b)(date|created|listed|updated|occurred|time|at)(\b|$)/i;
const STATUS_COL = /(^|\b)(status|channel|method|fulfillment|condition|category|settlement|source|outcome)(\b|$)/i;

/** Classifies a column so the PDF table keeps numbers, codes, dates and badges single-line while giving names/notes generous width. */
export function printColumnKind(column: string): PrintColumnKind {
  const clean = column.trim().toLowerCase();
  if (isMoneyColumn(clean)) return "money";
  if (DATE_COL.test(clean)) return "date";
  if (STATUS_COL.test(clean)) return "status";
  if (COMPACT_COL.test(clean)) return "compact";
  return "wide";
}

const KEY_PRINT_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  "business-report": ["from", "to", "gross sales", "refunds", "cost of goods", "net item profit", "general overhead", "store net result", "completed orders"],
  orders: ["reference", "created", "channel", "status", "payment status", "customer", "phone", "total", "paid"],
  "stock-items": ["code", "condition", "model", "price", "price alone", "available", "warranty", "stock cost", "potential profit"],
  returns: ["created", "status", "category", "item code", "item name", "customer", "phone", "refund", "reason"],
  "supplier-returns": ["created", "supplier", "purchase", "item code", "item name", "category", "settlement", "refund", "reason"]
};

export const MAX_COMFORTABLE_PRINT_COLUMNS = 9;

/**
 * Picks a spacious, balanced set of column indices for wide tables (> 9 columns) so A4 Landscape PDFs
 * never squeeze 15-21 columns into unreadable slivers. Users can still toggle any column on/off in the preview.
 */
export function defaultVisibleColumnIndices(dataset: string, columns: readonly string[]): number[] {
  if (columns.length <= MAX_COMFORTABLE_PRINT_COLUMNS) {
    return columns.map((_, idx) => idx);
  }
  const preferred = KEY_PRINT_COLUMNS[dataset];
  if (preferred) {
    const preferredSet = new Set(preferred.map((col) => col.toLowerCase()));
    const matched = columns
      .map((col, idx) => ({ idx, key: col.trim().toLowerCase() }))
      .filter((entry) => preferredSet.has(entry.key))
      .map((entry) => entry.idx);
    if (matched.length >= 4) return matched;
  }
  // Fallback for unknown wide tables: keep leading columns + all summable money columns up to MAX_COMFORTABLE_PRINT_COLUMNS.
  const picked = new Set<number>();
  for (let i = 0; i < columns.length && picked.size < MAX_COMFORTABLE_PRINT_COLUMNS; i += 1) {
    if (isMoneyColumn(columns[i] ?? "")) picked.add(i);
  }
  for (let i = 0; i < columns.length && picked.size < MAX_COMFORTABLE_PRINT_COLUMNS; i += 1) {
    picked.add(i);
  }
  return [...picked].sort((a, b) => a - b);
}
