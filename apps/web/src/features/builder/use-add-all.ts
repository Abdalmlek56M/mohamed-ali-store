"use client";

import { useCart } from "@/features/cart/cart-context";
import { cartLinesOf, type Evaluation } from "./builder-summary";

/** "Add All to Cart": every part of the build goes into the cart as a line priced the way the build was, and the mini cart opens. */
export function useAddAll(evaluation: Evaluation): () => void {
  const { add, open } = useCart();
  return () => {
    for (const line of cartLinesOf(evaluation)) add(line);
    open();
  };
}
