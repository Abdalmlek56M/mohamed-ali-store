import { latinNumber } from "../../../lib/digits.ts";

/** A positive amount with at most two decimal places, transported as a JSON number without rounding the entered amount. */
export function relistPrice(text: string): number | null {
  const clean = text.trim();
  if (!/^[0-9٠-٩۰-۹.,٫]+$/.test(clean)) return null;
  const normalized = latinNumber(clean);
  if (!/^\d{1,16}(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  const [egp, piastres = ""] = normalized.split(".");
  const [sentEgp, sentPiastres = ""] = String(value).split(".");
  return value > 0 && Number(egp) === Number(sentEgp) && piastres.padEnd(2, "0") === sentPiastres.padEnd(2, "0") ? value : null;
}
