"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "@/i18n/navigation";
import { clearCatalogPending, markCatalogPending } from "./catalog-pending";

const SLOW_MS = 5000;

/** Navigates to a catalog URL from a control that is not a link (select, checkbox, chip): the grid dims until the new results arrive. */
export function useCatalogNavigate(): (href: string) => void {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return useCallback(
    (href: string) => {
      markCatalogPending(href);
      clearTimeout(timer.current);
      timer.current = setTimeout(clearCatalogPending, SLOW_MS);
      router.push(href);
    },
    [router]
  );
}
