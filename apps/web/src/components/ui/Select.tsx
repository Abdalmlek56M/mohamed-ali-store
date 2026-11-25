import type { ReactNode } from "react";
import { fieldClass } from "./field-class";
import { ChevronDownIcon } from "./icons";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface SelectProps<T extends string> {
  label: string;
  labelEnd?: ReactNode;
  name: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  hint?: string;
  error?: string | null;
  disabled?: boolean;
  labelClassName?: string;
}

/** Native accessible `<select>` matching `Field` height, outline, and chevron stroke (`brief.md §6`: `select`). */
export function Select<T extends string>({
  label,
  labelEnd,
  name,
  value,
  onChange,
  options,
  hint,
  error,
  disabled,
  labelClassName
}: SelectProps<T>) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-xs font-bold text-fg">
      <span className={`flex min-w-0 flex-wrap items-center justify-between gap-1.5${labelClassName ? ` ${labelClassName}` : ""}`}>
        <span>{label}</span>
        {labelEnd}
      </span>
      <span className="relative flex items-center">
        <select
          name={name}
          value={value}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => {
            const chosen = options.find((option) => option.value === event.target.value);
            if (chosen) onChange(chosen.value);
          }}
          className={`${fieldClass} md:appearance-none md:bg-none md:pe-10`}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 end-3 hidden items-center text-muted md:flex [@media(pointer:coarse)]:hidden">
          <ChevronDownIcon size={16} />
        </span>
      </span>
      {hint && !error ? (
        <span id={hintId} className="text-xs font-normal text-muted">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} role="alert" className="text-xs font-medium text-danger-text">
          {error}
        </span>
      ) : null}
    </label>
  );
}
