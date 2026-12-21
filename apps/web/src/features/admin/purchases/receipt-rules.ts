import type { PurchaseLineView } from "./purchases-api.ts";

export type BatchInputs = Record<string, { quantity: string; serials: string }>;
type Source = Pick<PurchaseLineView, "id" | "remainingQuantity">;

/** A missing list means receive everything on the server. Never send an empty partial selection. */
export function planReceipt(source: readonly Source[], values: BatchInputs) {
  const lines: { purchaseLineId: string; quantity: number; serialNumbers: string[] }[] = [];
  const errors = new Map<string, "invalidQuantity" | "invalidSerials" | "duplicateSerial">();
  const seen = new Set<string>();
  let count = 0;
  for (const line of source) {
    const input = values[line.id];
    if (!input) continue;
    const value = input.quantity.trim();
    const quantity = Number(value);
    const serialNumbers = input.serials.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if ((value && !/^\d+$/.test(value)) || !Number.isSafeInteger(quantity) || quantity > line.remainingQuantity) {
      errors.set(line.id, "invalidQuantity");
    } else if (serialNumbers.length > quantity || serialNumbers.some(s => s.length > 64)) {
      errors.set(line.id, "invalidSerials");
    } else if (quantity > 0) {
      for (const serial of serialNumbers) {
        const key = serial.toUpperCase();
        if (seen.has(key)) errors.set(line.id, "duplicateSerial");
        seen.add(key);
      }
      lines.push({ purchaseLineId: line.id, quantity, serialNumbers });
      count += quantity;
    }
  }
  return { lines, count, errors, valid: count > 0 && !errors.size };
}
