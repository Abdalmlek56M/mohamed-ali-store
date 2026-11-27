import type { ReactNode } from "react";
import { cx } from "@/components/ds/variants";

/** One bordered block of an order page: a title and its content. Shared by the account order page and the tracking page. */
export function OrderSection({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx("flex flex-col gap-4 rounded-md border border-border bg-surface p-4 md:p-5", className)}>
      <h3 className="font-display text-h3 text-text">{title}</h3>
      {children}
    </section>
  );
}

/** Label and value pairs of an order block, two columns from `sm`. */
export function OrderFacts({ children }: { children: ReactNode }) {
  return <dl className="grid min-w-0 flex-1 grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">{children}</dl>;
}

export function OrderFact({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cx("flex min-w-0 flex-col gap-0.5", wide && "sm:col-span-2")}>
      <dt className="text-small text-text-3">{label}</dt>
      <dd className="text-body text-text">{children}</dd>
    </div>
  );
}
