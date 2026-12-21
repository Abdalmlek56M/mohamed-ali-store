import { Banknote, BanknoteArrowDown, CircleAlert, Coins, HandCoins, RotateCcw, Wallet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatEgp } from "@/lib/format";
import { Button } from "../kit/Button";
import type { Statement } from "./commissions-api";

export function CommissionBalance({ data, filtered, onPay }: {
  data: Statement;
  filtered: boolean;
  onPay?: () => void;
}) {
  const t = useTranslations("admin.commissions");
  const locale = useLocale();
  const partial = filtered || !data.totalsComplete;
  const totals = [
    ["accrued", data.accruedTotal, Coins],
    ["paid", data.paidTotal, Banknote],
    ["reversed", data.totalReversedAccrual ?? data.reversedTotal, RotateCcw],
    ...(data.recoveredTotal > 0 ? [["recovered", data.recoveredTotal, BanknoteArrowDown]] as const : [])
  ] as const;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="overflow-hidden rounded-2xl border border-border">
        <div className={`flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5 ${partial
          ? "bg-surface-2" : "bg-linear-to-br from-primary-soft to-primary-soft/35"}`}>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="flex items-center gap-2 text-small font-semibold text-text-2">
              <Wallet size={18} aria-hidden className={partial ? "text-text-2" : "text-link"} />
              {t(partial ? "shownBalance" : "due")}
            </span>
            <bdi className="font-price text-h1 font-bold tabular-nums text-text">
              {formatEgp(partial ? data.outstandingTotal : data.payableBalance, locale)}
            </bdi>
          </div>
          {onPay && <Button className="max-sm:w-full" variant="primary" icon={HandCoins} onClick={onPay}>{t("pay")}</Button>}
        </div>
        <dl className="m-0 flex flex-wrap gap-y-3 border-t border-border py-3">
          {totals.map(([label, value, Icon]) => (
            <div key={label} className="flex min-w-fit flex-1 flex-col gap-1.5 border-s border-border px-1.5 text-center first:border-s-0 sm:px-3">
              <dt className="flex flex-col items-center justify-center gap-1.5 text-caption font-medium text-text-2 sm:flex-row">
                <Icon size={16} aria-hidden className={label === "paid" ? "text-success" : "text-text-2"} />
                {t(label)}
              </dt>
              <dd className="m-0 font-price text-small font-semibold tabular-nums [overflow-wrap:normal] sm:text-base"><bdi>{formatEgp(value, locale)}</bdi></dd>
            </div>
          ))}
        </dl>
      </div>
      {data.pendingAfterPayoutReviewTotal > 0 &&
        <div role="status" className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft/60 p-3 text-small">
          <CircleAlert size={19} aria-hidden className="mt-0.5 shrink-0 text-warning" />
          <div className="flex flex-col gap-1">
            <strong className="text-warning">{t("reviewTitle")}</strong>
            <span className="text-text">{t("review", { amount: formatEgp(data.pendingAfterPayoutReviewTotal, locale) })}</span>
          </div>
        </div>}
      {!data.totalsComplete && <p role="status" className="m-0 text-small text-warning">{t("limited")}</p>}
    </div>
  );
}
