import { X, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type InputHTMLAttributes } from "react";
import { FieldShell, fieldDescribedBy } from "./FieldShell";
import { CONTROL_BASE, CONTROL_HEIGHT, cx, ICON_STROKE, WRAPPER_FOCUS, type Size } from "./variants";

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "prefix"> {
  label: string;
  hideLabel?: boolean;
  helper?: string;
  error?: string;
  size?: Size;
  startIcon?: LucideIcon;
  prefixText?: string;
  suffixText?: string;
  /** Shows a clear button while the field has a value. */
  onClear?: () => void;
  wrapperClassName?: string;
}

export function TextField({
  label,
  hideLabel,
  helper,
  error,
  size = "md",
  startIcon: StartIcon,
  prefixText,
  suffixText,
  onClear,
  wrapperClassName,
  id: idProp,
  className,
  required,
  disabled,
  value,
  ...rest
}: TextFieldProps) {
  const t = useTranslations("ds");
  const generated = useId();
  const id = idProp ?? generated;
  const hasValue = value !== undefined && value !== null && String(value).length > 0;

  return (
    <FieldShell id={id} label={label} hideLabel={hideLabel} helper={helper} error={error} required={required} className={wrapperClassName}>
      <div
        className={cx(
          CONTROL_BASE,
          CONTROL_HEIGHT[size],
          "flex items-center gap-2 px-3",
          WRAPPER_FOCUS,
          disabled
            ? "cursor-not-allowed border-border bg-surface-3 text-text-3"
            : error
              ? "border-danger"
              : "border-border-strong hover:border-text-3"
        )}
      >
        {StartIcon ? <StartIcon className="size-5 shrink-0 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" /> : null}
        {prefixText ? <span className="shrink-0 text-text-3">{prefixText}</span> : null}
        <input
          {...rest}
          id={id}
          value={value}
          required={required}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={fieldDescribedBy(id, helper, error)}
          className={cx("h-full w-full min-w-0 flex-1 bg-transparent text-text outline-none placeholder:text-text-3 disabled:cursor-not-allowed", className)}
        />
        {suffixText ? <span className="shrink-0 text-text-3">{suffixText}</span> : null}
        {onClear && hasValue && !disabled ? (
          <button
            type="button"
            onClick={onClear}
            aria-label={t("clear")}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-text-3 transition-colors duration-120 ease-standard hover:bg-surface-3 hover:text-text"
          >
            <X className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </FieldShell>
  );
}
