"use client";

import type { ReactNode } from "react";
import { cx } from "@/components/ds/variants";
import { useCatalogPending } from "./use-catalog-pending";

/** The results area: dims while the next results of the same page are loading, so the grid does not jump. */
export function CatalogResults({ children }: { children: ReactNode }) {
  const pending = useCatalogPending();
  return (
    <div aria-busy={pending || undefined} className={cx("flex flex-col gap-6 transition-opacity duration-200 motion-reduce:transition-none", pending && "opacity-60")}>
      {children}
    </div>
  );
}
