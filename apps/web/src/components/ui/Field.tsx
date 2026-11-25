import type { ComponentType, HTMLInputTypeAttribute, ReactNode, Ref } from "react";
import { latinNumber } from "@/lib/digits";
import { fieldClass, textAreaClass } from "./field-class";

export interface FieldProps {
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

/**
 * Labelled single-line input (`brief.md §6`: `field`).
 * Numeric inputs accept Eastern Arabic digits (`٠-٩`) and convert them to Western digits via `latinNumber`.
 */
export function Field({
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
}: FieldProps) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  const numeric = type === "number";

  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-xs font-bold text-fg">
      <span className={`flex min-w-0 flex-wrap items-center justify-between gap-1.5${labelClassName ? ` ${labelClassName}` : ""}`}>
        <span>{label}</span>
        {labelEnd}
      </span>
      <span className="relative flex items-center">
        {StartIcon ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3.5 flex items-center text-muted">
            <StartIcon size={18} />
          </span>
        ) : null}
        <input
          name={name}
          type={numeric ? "text" : type}
          inputMode={numeric ? (step === "1" ? "numeric" : "decimal") : inputMode}
          value={value}
          required={required}
          disabled={disabled}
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
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(numeric ? latinNumber(event.target.value) : event.target.value)}
          className={`${fieldClass}${StartIcon ? " ps-10" : ""}${endSlot ? " pe-11" : ""}${ltr ? " text-start tabular-nums" : ""}`}
        />
        {endSlot ? <span className="absolute inset-y-0 end-2 flex items-center">{endSlot}</span> : null}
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

export interface TextAreaProps {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string | null;
  hint?: string;
  maxLength?: number;
  dir?: "ltr" | "rtl";
  labelEnd?: ReactNode;
  textareaRef?: Ref<HTMLTextAreaElement>;
}

/** Labelled multi-line textarea matching `Field`. */
export function TextArea({
  label,
  name,
  value,
  onChange,
  rows = 3,
  placeholder,
  required,
  disabled,
  error,
  hint,
  maxLength,
  dir,
  labelEnd,
  textareaRef
}: TextAreaProps) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-xs font-bold text-fg">
      <span className="flex min-w-0 flex-wrap items-center justify-between gap-1.5">
        <span>{label}</span>
        {labelEnd}
      </span>
      <textarea
        ref={textareaRef}
        name={name}
        value={value}
        rows={rows}
        required={required}
        disabled={disabled}
        maxLength={maxLength}
        dir={dir}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
        className={textAreaClass}
      />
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
