"use client";

import { Children, useSyncExternalStore, type ReactNode } from "react";

const mobile = "(width < 48rem)";
function subscribe(update: () => void) {
  const query = window.matchMedia(mobile);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

/** Keep visual, tab and screen-reader order together without rendering a second set of ads. */
export function ReverseMobileRow({ children }: { children: ReactNode }) {
  const reversed = useSyncExternalStore(subscribe, () => window.matchMedia(mobile).matches, () => false);
  const cards = Children.toArray(children);
  return reversed ? cards.reverse() : cards;
}
