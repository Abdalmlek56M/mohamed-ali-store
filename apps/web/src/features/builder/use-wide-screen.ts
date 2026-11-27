"use client";

import { useSyncExternalStore } from "react";

const WIDE_QUERY = "(min-width: 1024px)";

const subscribe = (notify: () => void) => {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};

/** `true` from the `lg` breakpoint up (two columns); `false` on the server and on phones and tablets. */
export function useWideScreen(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(WIDE_QUERY).matches, () => false);
}
