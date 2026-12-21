type Unit = {
  unitId: string;
  serialNumber?: string | null;
  serialState?: string | null;
  hasSerial?: boolean;
  missingSerialReason?: string | null;
};

export type SerialState = "Present" | "Missing" | "Redacted" | "Unknown";

/** Never infer absence from a null value on an older or restricted response. */
export function serialState(unit: Omit<Unit, "unitId">, visible: boolean): SerialState {
  if (unit.serialState === "Redacted") return "Redacted";
  if (unit.serialState === "Missing" || unit.hasSerial === false) return "Missing";
  if (unit.serialState === "Present" || unit.hasSerial || unit.serialNumber?.trim())
    return visible && unit.serialNumber?.trim() ? "Present" : "Redacted";
  return visible ? "Missing" : "Unknown";
}

/** Match OrderStatusService: allow tab and line breaks, reject other control characters. */
export function validSerialReason(raw: string): boolean {
  const text = raw.trim();
  return text.length > 0 && text.length <= 500 && !Array.from(text).some(char =>
    /\p{Cc}/u.test(char) && !"\n\r\t".includes(char));
}

export function serialReview<T extends Unit>(units: readonly T[], reasons: Record<string, string>,
  visible: boolean, required: boolean, pending: Record<string, string> = {}) {
  const missing: T[] = [];
  const exceptions: { unitId: string; reason: string }[] = [];
  let complete = units.length > 0;
  let unknown = false;
  for (const unit of units) {
    const state = serialState(unit, visible);
    if (state === "Unknown") unknown = true;
    if (state !== "Missing") continue;
    if (unit.missingSerialReason?.trim()) continue;
    missing.push(unit);
    const raw = reasons[unit.unitId];
    if (pending[unit.unitId]?.trim()) complete = false;
    if (raw === undefined && !required) continue;
    const reason = raw?.trim() ?? "";
    if (!validSerialReason(reason)) complete = false;
    else exceptions.push({ unitId: unit.unitId, reason });
  }
  return { complete: complete && !unknown, missing, exceptions, unknown };
}
