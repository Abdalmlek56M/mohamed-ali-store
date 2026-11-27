import { useTranslations } from "next-intl";
import { formatAmount } from "@/lib/format";
import { cx } from "./variants";

/** A figure inside a sentence: the amount in the price font, then the currency ("EGP" / "ج.م"). */
export function Amount({ amount, className }: { amount: number; className?: string }) {
  const t = useTranslations("ds");
  return (
    <bdi className={cx("whitespace-nowrap font-price font-semibold tabular-nums", className)}>
      {formatAmount(amount)} <span className="font-sans">{t("currency")}</span>
    </bdi>
  );
}
