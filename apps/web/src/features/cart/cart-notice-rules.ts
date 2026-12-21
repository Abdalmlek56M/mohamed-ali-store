import type { Schemas } from "@mas/api-client";
import type { CartLine } from "./cart-rules.ts";

type Evaluation = Schemas["CartEvaluationView"];
type Review = Pick<Evaluation, "bundleConditionLost" | "withBoardConditionLost"> & {
  lines: Pick<Evaluation["lines"][number], "code" | "quantity" | "modelName" | "reasons" | "priceChanged">[];
  removedLines: Pick<Evaluation["removedLines"][number], "code" | "reason">[];
};

export type CartNotice = NonNullable<ReturnType<typeof cartNotice>>;

export function additionNotice(requested: CartLine[], accepted: CartLine[]) {
  return cartNotice(requested, {
    lines: accepted.map(row => ({ ...row, reasons: [], priceChanged: false })),
    removedLines: [], bundleConditionLost: false, withBoardConditionLost: false
  });
}

/** The request is the original count even when the server splits one model across price options. */
export function cartNotice(before: Pick<CartLine, "code" | "quantity" | "priceOption">[], view: Review) {
  const requested = new Map<string, number>();
  for (const row of before) requested.set(row.code, (requested.get(row.code) ?? 0) + row.quantity);

  const kept = new Map<string, { modelName: string; quantity: number }>();
  const reduced = new Set<string>();
  const removed = new Set(view.removedLines.map(row => row.code));
  let boardLost = false;
  let bundleLost = view.bundleConditionLost;
  for (const row of view.lines) {
    kept.set(row.code, { modelName: row.modelName, quantity: (kept.get(row.code)?.quantity ?? 0) + row.quantity });
    if (row.reasons.includes("QuantityReduced")) reduced.add(row.code);
    if (row.reasons.includes("WithBoardConditionLost")) boardLost = true;
    if (row.reasons.includes("BundleConditionLost")) bundleLost = true;
  }

  const reductions = [];
  for (const [code, { modelName, quantity }] of kept) {
    const original = requested.get(code);
    if (original === undefined || original <= quantity) continue;
    // A removed price option alone is not evidence of a stock shortage.
    if (removed.has(code) && !reduced.has(code)) continue;
    reductions.push({ code, modelName, original, quantity });
  }

  const boardRemoved = view.removedLines.some(row => row.reason === "RemovedWithBoardOnly");
  const bundleRemoved = view.removedLines.some(row => row.reason === "RemovedBundleOnly");
  const otherRemoved = view.removedLines.some(row => row.reason !== "RemovedWithBoardOnly" && row.reason !== "RemovedBundleOnly");
  // Older responses may also set the board flag when only an InBuild option was removed.
  boardLost ||= Boolean(view.withBoardConditionLost && !boardRemoved && before.some(row => row.priceOption === "WithBoard"));
  const updated = view.lines.some(row => row.priceChanged || row.reasons.length > 0);
  if (!updated && !boardLost && !bundleLost && !reductions.length && !view.removedLines.length) return null;
  return { reductions, boardLost, boardRemoved, bundleLost, bundleRemoved, otherRemoved };
}
