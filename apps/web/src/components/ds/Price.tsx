import { useTranslations } from "next-intl";
import { formatAmount } from "@/lib/format";
import { cx } from "./variants";

type PriceSize = "xl" | "md" | "sm";

const CURRENT: Record<PriceSize, string> = {
  xl: "font-price text-price-xl",
  md: "font-price text-price",
  sm: "font-price text-price-sm"
};

const CURRENCY: Record<PriceSize, string> = { xl: "text-h4", md: "text-small", sm: "text-caption" };

interface PriceProps {
  /** Keep catalog selectors off order totals, sticky duplicates and unrelated prices. */
  productAmount?: boolean;
  amount: number;
  /** Original price, shown struck through beside the current one. */
  previousAmount?: number;
  size?: PriceSize;
  /** Shows "Save {amount}" under the price when `previousAmount` is higher. */
  showSaving?: boolean;
  /** Struck through and muted: the item cannot be bought. */
  soldOut?: boolean;
  className?: string;
}

/** Current price, optional old price and saving. Currency: "EGP" in English, "ج.م" in Arabic. */
export function Price({ amount, previousAmount, size = "md", showSaving = false, soldOut = false, className, productAmount }: PriceProps) {
  const t = useTranslations("ds");
  const currency = t("currency");
  const saving = previousAmount !== undefined && previousAmount > amount ? previousAmount - amount : 0;

  return (
    <div className={cx("flex flex-col gap-0.5", className)}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className={cx(CURRENT[size], "whitespace-nowrap tabular-nums", soldOut ? "text-text-3 line-through" : "text-price-ink")}>
          <bdi className={productAmount ? "product-price" : undefined}>{formatAmount(amount)}</bdi> <span className={cx(CURRENCY[size], "font-sans font-semibold")}>{currency}</span>
        </span>
        {previousAmount !== undefined && previousAmount > amount ? (
          <span className="whitespace-nowrap font-price text-price-sm tabular-nums text-text-3 line-through">
            <bdi className={productAmount ? "product-old-price" : undefined}>{formatAmount(previousAmount)}</bdi> <span className="font-sans">{currency}</span>
          </span>
        ) : null}
      </div>
      {showSaving && saving > 0 ? (
        <span className="text-caption font-semibold text-success">{t("save", { amount: `${formatAmount(saving)} ${currency}` })}</span>
      ) : null}
    </div>
  );
}
