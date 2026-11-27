"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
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
      type="text" inputMode="decimal" dir="ltr" aria-label={label} placeholder={placeholder} value={value} aria-invalid={invalid || undefined}
      onChange={(event) => onChange(latinNumber(event.target.value))}
      className={`h-11 rounded-control border bg-surface px-3 text-start text-sm ${invalid ? "border-error" : "border-input-line"} ${className}`}
    />
  );
}

/** A titled card of the sale screen. */
export function FormSection({ title, badge, hint, aside, children }: {
  title: string;
  /** A pill after the section title (for example "اختياري"). */
  badge?: ReactNode;
  hint?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card
      title={<>{title}{badge ? <span className="ms-2 align-middle">{badge}</span> : null}</>}
      actions={aside}
      padding="md"
      className="gap-3"
    >
      {hint ? <p className="m-0 text-sm text-ink-muted">{hint}</p> : null}
      {children}
    </Card>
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

/** A pill that is a real radio input underneath (keyboard and screen readers work as for any radio group). */
export function ChipRadio({ name, label, selected, onSelect, onClear }: ChipRadioProps) {
  return (
    <label className="relative flex min-h-11 cursor-pointer items-center">
      <input
        type="radio"
        name={name}
        checked={selected}
        readOnly
        onClick={() => (selected && onClear ? onClear() : onSelect())}
        className="peer sr-only"
      />
      <span className="flex min-h-11 items-center rounded-full border border-input-line bg-surface px-4 text-sm transition-colors duration-150 peer-checked:border-transparent peer-checked:surface-strong peer-checked:font-bold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-orange motion-reduce:transition-none">
        {label}
      </span>
    </label>
  );
}
