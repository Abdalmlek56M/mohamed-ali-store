"use client";

import { CircleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";
import { ICON_STROKE } from "@/components/ds/variants";
import type { CheckoutFormState, FieldKey } from "./checkout-request";

export type SetField = <K extends keyof CheckoutFormState>(key: K, value: CheckoutFormState[K]) => void;

export interface SectionProps {
  form: CheckoutFormState;
  set: SetField;
  errors: readonly FieldKey[];
}

/** The message for a flagged field, or `undefined` when the field is fine. */
export function useFieldError(errors: readonly FieldKey[]): (key: FieldKey) => string | undefined {
  const t = useTranslations("checkout.errors");
  return (key) => (errors.includes(key) ? t(key) : undefined);
}

/**
 * A numbered checkout section: on a wide screen the number sits on a rail outside the panel and a line runs down to the next
 * section, so the page reads as one sequence; on a phone the number leads the panel's header.
 */
export function CheckoutSection({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  const titleId = useId();
  const label = String(number).padStart(2, "0");
  return (
    <section
      aria-labelledby={titleId}
      className="relative md:ps-14 md:after:absolute md:after:start-[1.1875rem] md:after:top-14 md:after:-bottom-3 md:after:z-0 md:after:w-px md:after:bg-border-strong md:last:after:hidden"
    >
      <span
        aria-hidden="true"
        className="absolute start-0 top-3 z-10 hidden size-10 items-center justify-center rounded-md bg-primary font-price text-small font-semibold tabular-nums text-on-primary shadow-sm ring-4 ring-bg md:inline-flex"
      >
        {label}
      </span>
      <div className="rounded-lg border border-border bg-surface shadow-xs">
        <header className="flex items-center gap-3 border-b border-border px-4 py-3 md:px-5 md:py-4">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary font-price text-small font-semibold tabular-nums text-on-primary md:hidden">
            {label}
          </span>
          <h2 id={titleId} className="min-w-0 flex-1 font-display text-h3 text-text">
            {title}
          </h2>
        </header>
        <div className="flex flex-col gap-4 p-4 md:p-5">{children}</div>
      </div>
    </section>
  );
}

/** The error line of a group of tiles (the ds fields show their own). */
export function GroupError({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-start gap-1 text-caption text-danger">
      <CircleAlert className="mt-px size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
      {children}
    </p>
  );
}
