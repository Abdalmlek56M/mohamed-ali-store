export const MAX_QUERY_LENGTH = 64;
const SERIAL_PREFIX = "SN:";
const explicitNumericSerial = /^SN:\s*([0-9]+)$/i;

/** Read the first query value. The API validates explicit serials without truncating them. */
export function parseLookupQuery(value: string | string[] | undefined): string {
  const first = Array.isArray(value) ? value[0] : value;
  const text = (first ?? "").trim();
  return text.toUpperCase().startsWith(SERIAL_PREFIX) ? text : text.slice(0, MAX_QUERY_LENGTH);
}

export function displayLookupQuery(query: string): string {
  return explicitNumericSerial.exec(query)?.[1] ?? query;
}

/** Path of the lookup page for a search text (no `?q=` for an empty one). */
export function lookupHref(query: string): string {
  const text = query.trim();
  const lookup = /^[0-9]+$/.test(text) ? `${SERIAL_PREFIX}${text}` : text;
  return lookup ? `/warranty?q=${encodeURIComponent(lookup)}` : "/warranty";
}

/** Days left are only told for a running warranty. */
export function daysLeftToShow(status: string, daysLeft: number | null): number | null {
  return status === "Active" ? daysLeft : null;
}
