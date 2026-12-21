"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ICON_STROKE } from "@/components/ds/variants";
import { latinNumber } from "@/lib/digits";
import type { PosField, PosForm } from "./pos-rules";

export type SetForm = <K extends keyof PosForm>(key: K, value: PosForm[K]) => void;

/** The message for a flagged field, or `null` when the field is fine. */
export function usePosError(errors: readonly PosField[]): (field: PosField) => string | null {
  const t = useTranslations("admin.pos.errors");
  return (field) => (errors.includes(field) ? t(field) : null);
}

interface MoneyInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  placeholder?: string;
  className?: string;
}

/** A bare money input for table cells and rows (the label is read by screen readers). */
export function MoneyInput({ label, value, onChange, invalid = false, placeholder, className = "w-28" }: MoneyInputProps) {
  return (
    <input
      type="text"
      inputMode="decimal"
      dir="ltr"
      aria-label={label}
      placeholder={placeholder}
      value={value}
      aria-invalid={invalid || undefined}
      onChange={(event) => onChange(latinNumber(event.target.value))}
      className={`min-h-[44px] md:min-h-0 md:h-10 rounded-xl border bg-surface px-3 text-start font-price text-body text-text shadow-2xs placeholder:text-text-3 transition-all duration-200 ease-standard focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus ${
        invalid ? "border-danger" : "border-border-strong/80 hover:border-text-3"
      } ${className}`}
    />
  );
}

export function SaleHeading({ title, icon: Icon, badge }: { title: string; icon: LucideIcon; badge?: ReactNode }) {
  return (
    <h2 className="flex min-w-0 items-center gap-2 font-display text-h3 font-bold text-text">
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-link sm:size-9">
        <Icon className="size-5" strokeWidth={ICON_STROKE} aria-hidden />
      </span>
      <span className="[overflow-wrap:anywhere]">{title}</span>
      {badge}
    </h2>
  );
}

/** A titled card of the sale screen. */
export function FormSection({ title, icon, badge, hint, aside, children }: {
  title: string;
  icon: LucideIcon;
  /** A badge after the section title (for example "اختياري"). */
  badge?: ReactNode;
  hint?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3.5 rounded-2xl bg-surface p-3.5 shadow-xs ring-1 ring-border/60 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SaleHeading icon={icon} title={title} badge={badge} />
        {aside ? <div className="flex flex-wrap items-center gap-2">{aside}</div> : null}
      </div>
      {hint ? <p className="text-small leading-relaxed text-text-2">{hint}</p> : null}
      {children}
    </section>
  );
}

interface ChipRadioProps {
  name: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
  /** Optional groups let a second click clear the choice. */
  onClear?: () => void;
}

/** A rectangular chip radio for POS choices (keyboard and screen readers work as for any radio group). */
export function ChipRadio({ name, label, selected, onSelect, onClear }: ChipRadioProps) {
  return (
    <label className="relative flex min-h-[44px] cursor-pointer items-center">
      <input
        type="radio"
        name={name}
        checked={selected}
        readOnly
        onClick={() => (selected && onClear ? onClear() : onSelect())}
        className="peer sr-only"
      />
      <span className="flex min-h-[44px] items-center rounded-xl border border-border-strong/80 bg-surface px-4 text-body font-medium text-text-2 shadow-2xs transition-all duration-200 ease-standard hover:border-text-3 hover:text-text peer-checked:border-primary peer-checked:bg-primary peer-checked:font-semibold peer-checked:text-on-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">
        {label}
      </span>
    </label>
  );
}
