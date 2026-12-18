import type { ReactNode, Ref } from "react";
import { textAreaClass } from "./TextField";

export interface TextAreaFieldProps {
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
  ref?: Ref<HTMLTextAreaElement>;
  textareaRef?: Ref<HTMLTextAreaElement>;
}

/** Controlled multi-line admin textarea built on design-system semantic tokens. */
export function TextAreaField({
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
  ref,
  textareaRef
}: TextAreaFieldProps) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="flex min-w-0 flex-wrap items-center justify-between gap-1.5 text-caption font-semibold text-text-2">
        <span>{label}</span>
        {labelEnd}
      </span>
      <textarea
        ref={textareaRef ?? ref}
        name={name}
        rows={rows}
        value={value}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        maxLength={maxLength}
        dir={dir}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
        className={textAreaClass}
      />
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
