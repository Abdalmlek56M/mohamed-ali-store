import { Check } from "lucide-react";
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { fieldDescribedBy } from "./FieldShell";
import { cx } from "./variants";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> {
  label: ReactNode;
  /** Keeps the label for assistive technology only (table selection). */
  hideLabel?: boolean;
  helper?: string;
  error?: string;
}

export function Checkbox({ label, hideLabel, helper, error, id: idProp, className, ...rest }: CheckboxProps) {
  const generated = useId();
  const id = idProp ?? generated;
  return (
    <div className={cx("flex flex-col gap-1", className)}>
      <label
        htmlFor={id}
        className="inline-flex cursor-pointer items-start gap-2.5 text-body text-text has-[:disabled]:cursor-not-allowed has-[:disabled]:text-text-3"
      >
        <span className="relative mt-0.5 inline-flex size-5 shrink-0">
          <input
            {...rest}
            id={id}
            type="checkbox"
            aria-invalid={error ? true : undefined}
            aria-describedby={fieldDescribedBy(id, helper, error)}
            className="peer size-5 cursor-pointer appearance-none rounded-xs border border-border-strong bg-surface transition-colors duration-120 ease-standard hover:border-text-3 checked:border-primary checked:bg-primary disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-3 disabled:checked:bg-text-3 aria-[invalid=true]:border-danger"
          />
          <Check
            className="pointer-events-none absolute inset-0 m-auto size-3.5 text-on-primary opacity-0 peer-checked:opacity-100"
            strokeWidth={3}
            aria-hidden="true"
          />
        </span>
        <span className={cx("flex flex-col", hideLabel && "sr-only")}>
          {/* One box, so a label with links (rich text) flows as one sentence instead of one flex row per part. */}
          <span>{label}</span>
          {helper && !error ? (
            <span id={`${id}-helper`} className="text-caption text-text-3">
              {helper}
            </span>
          ) : null}
        </span>
      </label>
      {error ? (
        <p id={`${id}-error`} className="ps-7.5 text-caption text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
