import { normalizeScannedSerial } from "../../../lib/serial-scanner-rules.ts";
import { MAX_RESTOCK_QUANTITY } from "./inventory-rules.ts";

type Warning = "duplicate" | "invalidSerial" | "batchLimit";
interface Batch {
  serials: string[];
  quantity: string;
  fixedQuantity?: boolean;
  warning: { key: Warning; position: number } | null;
}

type Edit = { type: "add"; raw: string } | { type: "remove"; index: number } | { type: "quantity"; value: string } | { type: "dismiss" };

export const emptyBatch: Batch = { serials: [], quantity: "1", warning: null };

/** Keep pasted rows separate. Reject an invalid batch as a whole so a corrected paste is safe to repeat. */
export function editBatch(batch: Batch, action: Edit): Batch {
  if (action.type === "quantity") return { ...batch, quantity: action.value, fixedQuantity: !!action.value.trim() };
  if (action.type === "dismiss") return { ...batch, warning: null };
  if (action.type === "remove") {
    return { ...batch, serials: batch.serials.filter((_, i) => i !== action.index) };
  }
  const rows = action.raw.split(/[\r\n\t]+/).map(s => s.trim()).filter(Boolean);
  if (!rows.length) return batch;
  if (rows.length + batch.serials.length > MAX_RESTOCK_QUANTITY) {
    return { ...batch, warning: { key: "batchLimit", position: MAX_RESTOCK_QUANTITY } };
  }
  const seen = new Set(batch.serials.map(value => value.toUpperCase()));
  const serials = [...batch.serials];
  for (const [index, row] of rows.entries()) {
    const value = normalizeScannedSerial(row);
    if (!value || value.length > 64 || Array.from(row).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) {
      return { ...batch, warning: { key: "invalidSerial", position: index + 1 } };
    }
    if (seen.has(value.toUpperCase())) return { ...batch, warning: { key: "duplicate", position: index + 1 } };
    seen.add(value.toUpperCase());
    serials.push(value);
  }
  return { ...batch, serials, quantity: batch.fixedQuantity ? batch.quantity : String(Math.max(Number(batch.quantity), serials.length)), warning: null };
}
