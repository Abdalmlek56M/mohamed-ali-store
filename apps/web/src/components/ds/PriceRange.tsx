import { useTranslations } from "next-intl";
import { TextField } from "./TextField";
import { cx } from "./variants";

export interface PriceRangeValue {
  min: string;
  max: string;
}

interface PriceRangeProps {
  value: PriceRangeValue;
  onChange: (next: PriceRangeValue) => void;
  legend: string;
  error?: string;
  className?: string;
}

/** Two number inputs (min and max) with the currency as suffix. */
export function PriceRange({ value, onChange, legend, error, className }: PriceRangeProps) {
  const t = useTranslations("ds");
  const field = { type: "number", inputMode: "numeric", min: 0, size: "sm", suffixText: t("currency"), wrapperClassName: "flex-1" } as const;
  return (
    <fieldset className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      <legend className="mb-1.5 text-small font-medium text-text-2">{legend}</legend>
      <div className="flex items-start gap-2">
        <TextField {...field} label={t("priceMin")} hideLabel value={value.min} placeholder={t("priceMin")} onChange={(e) => onChange({ ...value, min: e.target.value })} />
        <span aria-hidden="true" className="flex h-8 items-center text-text-3">
          –
        </span>
        <TextField {...field} label={t("priceMax")} hideLabel value={value.max} placeholder={t("priceMax")} onChange={(e) => onChange({ ...value, max: e.target.value })} />
      </div>
      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
