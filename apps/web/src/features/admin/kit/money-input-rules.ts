/** Convert a typed EGP amount to whole piastres without multiplying a decimal float. */
export function moneyInputPiastres(text: string): number | null {
  const value = text.trim();
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const piastres = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(piastres) && Math.round((piastres / 100) * 100) === piastres ? piastres : null;
}
