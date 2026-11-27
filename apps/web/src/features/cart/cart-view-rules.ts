import type { CartLine, PriceOption } from "./cart-rules.ts";

/** The words a cart line's spec line is made of (from the messages). */
export interface CartSpecLabels {
  condition: Readonly<Record<"New" | "Used", string>>;
  /** What a build line says instead of a condition. */
  build: string;
  /** The price options that need saying; `Alone` is the plain price and says nothing. */
  option: Readonly<Record<Exclude<PriceOption, "Alone">, string>>;
}

/** One id for a cart line: the same code can be in the cart with two price options. */
export function cartLineId(line: Pick<CartLine, "code" | "priceOption">): string {
  return `${line.code}:${line.priceOption}`;
}

export function findCartLine(lines: readonly CartLine[], id: string): CartLine | undefined {
  return lines.find((line) => cartLineId(line) === id);
}

/** Where the line's name links to: a build page, or the item's old code path (the proxy redirects it to the item's slug). */
export function cartLineHref(line: Pick<CartLine, "kind" | "code">): string {
  return line.kind === "Build" ? `/builds/${line.code}` : `/products/${line.code}`;
}

/** "New · With a Mohamed Ali motherboard"; the warranty label only while the shop shows warranty to customers. Never the item code. */
export function cartLineSpec(line: CartLine, labels: CartSpecLabels, warrantyVisible: boolean): string | undefined {
  const parts = [
    line.kind === "Build" ? labels.build : line.condition ? labels.condition[line.condition] : null,
    line.kind === "Build" || line.priceOption === "Alone" ? null : labels.option[line.priceOption],
    warrantyVisible ? line.warrantyLabel : null
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** How far a total is towards the free-shipping minimum, 0 to 100. */
export function freeShippingProgress(minimum: number | null, total: number): number {
  if (minimum === null || minimum <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((total / minimum) * 100)));
}

/** The cart and checkout pages already show the whole cart, so there the cart button goes to the page instead of opening the mini cart. */
export function opensMiniCart(pathname: string, wideScreen: boolean): boolean {
  return wideScreen && !/^\/(cart|checkout)(\/|$)/.test(pathname);
}
