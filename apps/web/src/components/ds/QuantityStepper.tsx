import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { cx, ICON_STROKE, type Size } from "./variants";

const HEIGHT: Record<Size, string> = { sm: "h-8", md: "h-10", lg: "h-12" };
const BUTTON: Record<Size, string> = { sm: "w-8", md: "w-10", lg: "w-12" };

interface QuantityStepperProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  size?: Size;
  /** Give compact editable rows 44px tap targets on phones. */
  mobileTouch?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Minus, value, plus. Both buttons stop at the bounds. */
export function QuantityStepper({ value, onChange, min = 1, max, size = "md", mobileTouch = false, disabled = false, className }: QuantityStepperProps) {
  const t = useTranslations("ds");
  const atMin = value <= min;
  const atMax = max !== undefined && value >= max;
  const step = "inline-flex h-full items-center justify-center text-text transition-colors duration-120 ease-standard hover:bg-surface-3 disabled:cursor-not-allowed disabled:text-text-3 disabled:hover:bg-transparent";

  return (
    <div
      role="group"
      aria-label={t("quantity")}
      className={cx(
        "inline-flex items-stretch overflow-hidden rounded-sm border bg-surface",
        disabled ? "border-border bg-surface-3" : "border-border-strong",
        HEIGHT[size],
        mobileTouch && "max-sm:min-h-[46px] max-sm:[&_button]:min-w-11",
        className
      )}
    >
      <button
        type="button"
        aria-label={t("decrease")}
        disabled={disabled || atMin}
        onClick={() => onChange(value - 1)}
        className={cx(step, BUTTON[size])}
      >
        <Minus className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
      </button>
      <span
        aria-live="polite"
        className={cx("inline-flex min-w-10 items-center justify-center px-2 text-body font-semibold tabular-nums", disabled ? "text-text-3" : "text-text")}
      >
        {value}
      </span>
      <button
        type="button"
        aria-label={t("increase")}
        disabled={disabled || atMax}
        onClick={() => onChange(value + 1)}
        className={cx(step, BUTTON[size])}
      >
        <Plus className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
      </button>
    </div>
  );
}
