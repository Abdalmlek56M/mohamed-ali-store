import type { StockStatus } from "../../components/ds/StockLine.tsx";
import type { Condition } from "../../lib/condition.ts";
import { LOW_STOCK_MAX } from "../catalog/item-card-rules.ts";
import { activeFeatures, type FeatureFacts, type FeatureKey } from "../home/home-rules.ts";

/** The stock line of a product page: a used part is always one piece, so only new items ever read "Only N left". */
export function productStock(available: number, condition: Condition): { status: StockStatus; count?: number } {
  if (available <= 0) return { status: "out" };
  return condition === "New" && available <= LOW_STOCK_MAX ? { status: "low", count: available } : { status: "in" };
}

export type PurchaseMode = "cart" | "notify" | "build";

/** The one main action of the page: notify me when sold out, the builder for a part sold only inside a build, else the cart. */
export function purchaseMode(soldOut: boolean, buildOnly: boolean): PurchaseMode {
  return soldOut ? "notify" : buildOnly ? "build" : "cart";
}

/** The quantity stepper shows only for a new item with more than one piece that is sold on its own. */
export function showsQuantity(item: { available: number; condition: Condition }, mode: PurchaseMode): boolean {
  return mode === "cart" && item.condition === "New" && item.available > 1;
}

/** The struck-through price: the standalone price of the same quantity, only when the chosen option is cheaper. */
export function previousTotal(alone: number, unitPrice: number, quantity: number): number | undefined {
  return alone > unitPrice ? alone * quantity : undefined;
}

/** The store facts shown under the purchase box: delivery, pickup and cash on delivery (the ways to pay are not repeated here). */
export function purchaseFeatures(facts: FeatureFacts): Exclude<FeatureKey, "payment">[] {
  return activeFeatures(facts).filter((key): key is Exclude<FeatureKey, "payment"> => key !== "payment");
}

/** The photo `by` steps from `index`, wrapping around the list. */
export function wrapIndex(index: number, by: number, count: number): number {
  return count < 1 ? 0 : (((index + by) % count) + count) % count;
}

/** The phone purchase bar shows once the main button has scrolled out of view above the screen (not while it is still below it). */
export function showsStickyBar(button: { isIntersecting: boolean; top: number }): boolean {
  return !button.isIntersecting && button.top < 0;
}

/** Only a clear horizontal swipe changes photos. Moving forward follows the reading direction. */
export function galleryStep(dx: number, dy: number, rtl: boolean): -1 | 0 | 1 {
  if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return 0;
  return (rtl ? dx > 0 : dx < 0) ? 1 : -1;
}
