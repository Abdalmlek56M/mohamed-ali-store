import type { Schemas } from "@mas/api-client";
import type { Evaluation } from "./builder-summary.ts";
import type { PartInput } from "./builder-state.ts";

type Quote = {
  total: number;
  lines: Pick<Schemas["QuoteLineView"], "code" | "quantity" | "unitPrice" | "lineTotal">[];
};
type Check = Pick<Evaluation, "total" | "canOrder" | "missingCodes"> & {
  parts: (Pick<Evaluation["parts"][number], "quantity" | "unitPrice" | "lineTotal" | "isAvailable"> & { item: { code: string } })[];
};

const cents = (amount: number) => Math.round(amount * 100);

/** A saved evaluation can retain usable parts even after another saved part goes missing. */
export function savedPartsForQuote(evaluation: Pick<Check, "canOrder" | "missingCodes"> & {
  parts: { item: { code: string }; quantity: number }[];
}): PartInput[] | null {
  if (!evaluation.canOrder || evaluation.missingCodes.length > 0) return null;
  return evaluation.parts.map(({ item, quantity }) => ({ code: item.code, quantity }));
}

/** Check and quote are independent reads. Only present a printable sheet for the same selection and prices. */
export function quoteMatchesCheck(requested: PartInput[], quote: Quote, check: Check) {
  if (!check.canOrder || check.missingCodes.length || !requested.length ||
      requested.length !== check.parts.length || requested.length !== quote.lines.length ||
      cents(quote.total) !== cents(check.total)) return false;

  const parts = new Map(check.parts.map(part => [part.item.code, part]));
  const lines = new Map(quote.lines.map(line => [line.code, line]));
  if (parts.size !== requested.length || lines.size !== requested.length) return false;
  let sum = 0;
  for (const { code, quantity } of requested) {
    const part = parts.get(code);
    const line = lines.get(code);
    if (!part?.isAvailable || !line || part.quantity !== quantity || line.quantity !== quantity ||
        cents(line.unitPrice) !== cents(part.unitPrice) || cents(line.lineTotal) !== cents(part.lineTotal) ||
        cents(line.lineTotal) !== cents(line.unitPrice * quantity)) return false;
    sum += cents(line.lineTotal);
    lines.delete(code);
  }
  return sum === cents(quote.total);
}
