import type { Schemas } from "@mas/api-client";
import type { CartLine } from "./cart-rules.ts";

type Evaluation = Schemas["CartEvaluationView"];

export function evaluationLines(lines: CartLine[]): Schemas["CartEvaluateLineRequest"][] {
  return lines.map(({ code, quantity, priceOption, unitPrice, kind }) => ({
    code, quantity, priceOption: kind === "Build" ? null : priceOption,
    expectedPriceOption: priceOption, expectedUnitPrice: unitPrice
  }));
}

export function reviewedLines(rows: Evaluation["lines"]): CartLine[] {
  const lines = new Map<string, CartLine>();
  for (const row of rows) {
    const { kind, priceOption, code, modelName, warrantyLabel, thumbnailStorageKey, unitPrice, quantity, maxQuantity } = row;
    if (kind !== "Build" && kind !== "Item") throw new Error("Unknown cart item");
    if (priceOption !== "InBuild" && priceOption !== "Alone" && priceOption !== "WithBoard") throw new Error("Unknown price option");
    const condition = kind === "Build" ? null : row.condition;
    if (kind === "Item" && condition !== "New" && condition !== "Used") throw new Error("Unknown condition");
    const key = code + ":" + priceOption;
    const previous = lines.get(key);
    const count = (previous?.quantity ?? 0) + quantity;
    if (previous && previous.unitPrice !== unitPrice) throw new Error("Inconsistent line prices");
    lines.set(key, {
      ...(row.priceLabels ? { priceLabels: row.priceLabels } : {}),
      kind, code, modelName, warrantyLabel, thumbnailStorageKey, priceOption, unitPrice, quantity: count,
      condition: condition === "New" || condition === "Used" ? condition : null,
      maxQuantity: Math.max(count, maxQuantity, previous?.maxQuantity ?? 0)
    });
  }
  return [...lines.values()];
}

export function needsReview(view: Pick<Evaluation, "requiresCustomerConfirmation" | "subtotal">, shown: number) {
  return view.requiresCustomerConfirmation || Math.round(view.subtotal * 100) !== Math.round(shown * 100);
}
