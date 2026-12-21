import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "@/components/ds/variants";

/** One bordered block of an order page: a title and its content. Shared by the account order page and the tracking page. */
export function OrderSection({ title, children, className, icon: Icon, heading: Heading = "h3" }: { title: string; icon?: LucideIcon; heading?: "h2" | "h3"; children: ReactNode; className?: string }) {
  return (
    <section className={cx("flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-4 shadow-2xs md:p-5", className)}>
      <Heading className="flex items-center gap-2.5 font-display text-h3 font-bold text-text">
        {Icon ? <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-link"><Icon className="size-5" aria-hidden="true" /></span> : null}
        {title}
      </Heading>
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
      <dd className="text-body text-text [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
