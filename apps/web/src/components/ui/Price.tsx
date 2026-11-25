import { useLocale } from "next-intl";
import { formatAmount } from "@/lib/format";

export type PriceSize = "sm" | "md" | "lg" | "xl";
export type PriceTone = "default" | "deal" | "muted";

const SIZE_CLASSES: Record<PriceSize, { value: string; currency: string; previous: string }> = {
  sm: { value: "text-sm font-extrabold", currency: "text-[11px] font-bold", previous: "text-xs" },
  md: { value: "text-lg font-extrabold", currency: "text-xs font-bold", previous: "text-xs" },
  lg: { value: "text-2xl font-black", currency: "text-sm font-bold", previous: "text-sm" },
  xl: { value: "text-3xl md:text-4xl font-black", currency: "text-base font-bold", previous: "text-base" }
};

export interface PriceProps {
  amount: number;
  /** Optional original price shown struck-through beside a deal price. */
  previousAmount?: number | null;
  size?: PriceSize;
  /** `deal` highlights the price in `--cyan` (`#86DCFF` in dark, AA deep blue in light). */
  tone?: PriceTone;
  /** Strikes the price clearly when the item is out of stock (`brief.md §4`). */
  soldOut?: boolean;
  className?: string;
}

/**
 * Dedicated EGP price readout (`brief.md §2, §4, §6`):
 * Montserrat 800–900, tabular figures, Western digits, locale currency label (`ج.م` / `EGP`).
 */
export function Price({
  amount,
  previousAmount = null,
  size = "md",
  tone = "default",
  soldOut = false,
  className = ""
}: PriceProps) {
  const locale = useLocale();
  const formatted = formatAmount(amount);
  const currency = locale === "ar" ? "ج.م" : "EGP";
  const scale = SIZE_CLASSES[size];

  const colour = soldOut
    ? "text-muted line-through decoration-2"
    : tone === "deal"
      ? "text-cyan-text"
      : tone === "muted"
        ? "text-muted"
        : "text-fg";

  const showPrevious = !soldOut && previousAmount !== null && previousAmount > amount;

  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5 ${className}`}>
      <span className={`inline-flex items-baseline gap-1 ${colour}`}>
        {locale === "ar" ? (
          <>
            <span dir="ltr" className={`price-num leading-none ${scale.value}`}>
              {formatted}
            </span>
            <span className={scale.currency}>{currency}</span>
          </>
        ) : (
          <>
            <span className={`price-num ${scale.currency}`}>{currency}</span>
            <span dir="ltr" className={`price-num leading-none ${scale.value}`}>
              {formatted}
            </span>
          </>
        )}
      </span>
      {showPrevious ? (
        <span dir="ltr" className={`price-num font-semibold text-muted line-through ${scale.previous}`}>
          {formatAmount(previousAmount)}
        </span>
      ) : null}
    </span>
  );
}
