import { useId, type ComponentType, type HTMLInputTypeAttribute, type ReactNode } from "react";
import { latinNumber } from "@/lib/digits";

export const FIELD_BASE =
  "w-full rounded-xl border border-border-strong/80 bg-surface px-3.5 text-body font-medium text-text shadow-2xs placeholder:text-text-3 transition-[border-color,box-shadow,background-color] duration-150 ease-standard hover:border-text-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-3 disabled:text-text-3 aria-[invalid=true]:border-danger";

/** Standard 44px single-line input class aligned with admin buttons. */
export const fieldClass = `h-11 ${FIELD_BASE}`;

/** Multi-line textarea class. */
export const textAreaClass = `min-h-24 py-2.5 ${FIELD_BASE}`;

export interface TextFieldProps {
  label: string;
  labelEnd?: ReactNode;
  name: string;
  value: string;
  onChange: (value: string) => void;
  type?: HTMLInputTypeAttribute;
  ltr?: boolean;
  autoComplete?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  hint?: string;
  error?: string | null;
  dir?: "ltr" | "rtl";
  inputMode?: "none" | "text" | "tel" | "url" | "email" | "numeric" | "decimal" | "search";
  max?: string;
  min?: string;
  step?: string;
  maxLength?: number;
  onEnter?: () => void;
  lang?: string;
  autoFocus?: boolean;
  startIcon?: ComponentType<{ size?: number }>;
  endSlot?: ReactNode;
  labelClassName?: string;
}

/** Controlled single-line admin input built on design-system semantic tokens with Arabic-digit normalisation for numbers. */
export function TextField({
  label,
  labelEnd,
  name,
  value,
  onChange,
  type = "text",
  ltr = false,
  autoComplete,
  placeholder,
  required,
  disabled,
  readOnly,
  hint,
  error,
  dir,
  inputMode,
  max,
  min,
  step,
  maxLength,
  onEnter,
  autoFocus,
  lang,
  startIcon: StartIcon,
  endSlot,
  labelClassName
}: TextFieldProps) {
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const hintId = `${fieldId}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  const numeric = type === "number";

  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className={`flex min-w-0 flex-wrap items-center justify-between gap-1.5 text-caption font-semibold text-text-2${labelClassName ? ` ${labelClassName}` : ""}`}>
        <span id={fieldId}>{label}</span>
        {labelEnd}
      </span>
      <span className="relative flex items-center">
        {StartIcon ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3.5 flex items-center text-text-3">
            <StartIcon size={17} />
          </span>
        ) : null}
        <input
          name={name}
          type={numeric ? "text" : type}
          inputMode={numeric ? (step === "1" ? "numeric" : "decimal") : inputMode}
          value={value}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          max={numeric ? undefined : max}
          min={numeric ? undefined : min}
          step={numeric ? undefined : step}
          maxLength={maxLength}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          lang={lang}
          placeholder={placeholder}
          onKeyDown={
            onEnter
              ? (event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  onEnter();
                }
              : undefined
          }
          dir={ltr ? "ltr" : dir}
          aria-labelledby={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(numeric ? latinNumber(event.target.value) : event.target.value)}
          className={`${fieldClass}${StartIcon ? " ps-10" : ""}${endSlot ? " pe-11" : ""}${ltr ? " text-start font-price tabular-nums" : ""}`}
        />
        {endSlot ? <span className="absolute inset-y-0 end-2 flex items-center">{endSlot}</span> : null}
      </span>
      {hint && !error ? (
        <span id={hintId} className="text-caption font-normal text-text-3">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} role="alert" className="text-caption font-semibold text-danger">
          {error}
        </span>
      ) : null}
    </label>
  );
}
