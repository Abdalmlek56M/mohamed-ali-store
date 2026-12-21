"use client";

import { ChartNoAxesCombined, Check, ChevronDown, Clock, ReceiptText } from "lucide-react";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Kbd } from "@/components/ds/Kbd";
import { TextField } from "@/components/ds/TextField";
import { useCouponProblemText } from "@/lib/coupon-problem-text";
import { formatEgp, joinValues } from "@/lib/format";
import { PARTNERS_ENABLED } from "../partner-feature";
import type { PosPreview } from "./pos-api";

interface PosSummaryProps {
  reviewPrice: boolean;
  onReviewed: () => void;
  lineCount: number;
  /** The server's pricing of the cart; null until the first answer or while the cart has nothing to price. */
  preview: PosPreview | null;
  /** The server's message when the last preview failed. */
  previewError: string | null;
  onRetry: () => void;
  busy: boolean;
  /** The server's message for a sale that failed. */
  saleError: string | null;
  onSell: (confirm: boolean) => void;
  couponCode: string;
  onCouponCode: (code: string) => void;
  /** The payment rows, shown between the numbers and the sell buttons. */
  children: ReactNode;
}

function Row({ label, value, tone }: { label: string; value: string; tone?: "danger" }) {
  return (
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-body [overflow-wrap:anywhere]">
      <dt className="text-text-2">{label}</dt>
      <dd dir="ltr" className={`m-0 text-end font-price font-semibold ${tone === "danger" ? "text-danger" : "text-text"}`}>{value}</dd>
    </div>
  );
}

/** The sticky checkout panel: the big total, what the server priced (cost and profit only when the staff may see them), the payment, warnings and the two sell buttons. */
export function PosSummary({ reviewPrice, onReviewed, lineCount, preview, previewError, onRetry, busy, saleError, onSell, couponCode, onCouponCode, children }: PosSummaryProps) {
  const t = useTranslations("admin.pos.summary");
  const kit = useTranslations("admin.kit");
  const locale = useLocale();
  const egp = (amount: number) => formatEgp(amount, locale);
  const problemText = useCouponProblemText();
  const coupon = preview?.coupon ?? null;
  const staffDiscount = preview?.staffDiscount ?? preview?.discount ?? 0;
  const blocked = !preview || !!coupon?.problem || reviewPrice;
  const showBreakdown = preview && (preview.offerDiscountTotal > 0 || staffDiscount > 0 ||
    (coupon && !coupon.problem) || preview.deliveryFee > 0);
  const shares = PARTNERS_ENABLED ? preview?.partnerShares ?? [] : [];

  return (
    <aside aria-label={t("title")} className="flex min-w-0 flex-col gap-3.5 rounded-2xl bg-surface p-3.5 shadow-sm ring-1 ring-border/60 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-bar p-4 text-on-bar shadow-xs">
        <span className="flex items-center gap-2 text-small font-semibold"><ReceiptText className="size-5" aria-hidden />{t("total")}</span>
        <bdi dir="ltr" className="font-price text-[clamp(1.4rem,7vw,1.75rem)] font-bold leading-tight tabular-nums [overflow-wrap:anywhere]">
          {preview === null ? "—" : egp(preview.total)}
        </bdi>
        <span className="basis-full text-caption text-on-bar-2">
          {previewError ? null : preview === null ? (lineCount === 0 ? t("empty") : t("calculating")) : `${t("lines")}: ${lineCount}`}
        </span>
      </div>

      {showBreakdown ? (
        <dl className="m-0 flex flex-col gap-1.5">
          <Row label={t("sale")} value={egp(preview.linesTotal)} />
          {preview.offerDiscountTotal > 0 ? <Row label={t("offers")} value={`− ${egp(preview.offerDiscountTotal)}`} /> : null}
          {staffDiscount > 0 ? <Row label={t("manualDiscount")} value={`− ${egp(staffDiscount)}`} /> : null}
          {coupon && !coupon.problem ? <Row label={t("couponDiscount", { code: coupon.code ?? "" })} value={`− ${egp(coupon.discount)}`} /> : null}
          {preview.deliveryFee > 0 ? <Row label={t("delivery")} value={egp(preview.deliveryFee)} /> : null}
        </dl>
      ) : null}
      {preview && (preview.costTotal !== null || preview.profit !== null || shares.length > 0) ? (
        <details className="group rounded-xl border border-border bg-surface-2/50" open={preview.profit !== null && preview.profit < 0 || undefined}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-small font-semibold text-text-2 focus-visible:outline-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
            <ChartNoAxesCombined className="size-4 text-link" aria-hidden />
            {t("internal")}
            <ChevronDown aria-hidden className="ms-auto size-4 transition-transform duration-200 ease-standard group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <dl className="mx-3 mb-3 flex flex-col gap-2 border-t border-border pt-3">
            {preview.costTotal !== null ? <Row label={t("cost")} value={egp(preview.costTotal)} /> : null}
            {preview.profit !== null ? <Row label={t("profit")} value={egp(preview.profit)} tone={preview.profit < 0 ? "danger" : undefined} /> : null}
            {shares.map((share) => <Row key={share.partnerId} label={joinValues([t("partners"), share.partnerName], locale)} value={egp(share.amount)} />)}
          </dl>
        </details>
      ) : null}

      <TextField
        label={t("couponLabel")}
        dir="ltr"
        value={couponCode}
        maxLength={30}
        autoComplete="off"
        onChange={(event) => onCouponCode(event.target.value.toUpperCase())}
        error={coupon?.problem ? problemText(coupon.problem) : undefined}
        className="font-price"
      />

      <div className="border-t border-border pt-4">{children}</div>

      {preview && !coupon?.problem && reviewPrice ? (
        <div className="flex flex-col gap-2">
          <Alert tone="warning">{t("reviewPrice")}</Alert>
          <Button type="button" variant="outline" onClick={onReviewed}>{t("acceptPrice")}</Button>
        </div>
      ) : preview?.couponChanged && preview.couponChangeReason === "ReevaluatedForPhone" && !coupon?.problem ? <p role="status" className="text-caption text-text-2">{t("phoneChecked")}</p> : null}
      {preview?.hasMissingSerials && (
        <Alert tone="warning">{t("serialWarning")}</Alert>
      )}
      {preview?.customerBlacklisted ? (
        <Alert tone="danger">{t("blacklisted")}</Alert>
      ) : null}
      {preview && preview.warnings.length > 0 ? (
        <Alert tone="warning" title={t("warnings")}>
          <ul className="m-0 list-disc ps-5">{preview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        </Alert>
      ) : null}
      {preview && preview.returningToStock.length > 0 ? (
        <p className="text-caption text-text-2">
          {t("returning", { count: preview.returningToStock.length, codes: preview.returningToStock.map((part) => part.code).join(", ") })}
        </p>
      ) : null}
      {previewError ? <p role="alert" className="text-caption text-danger">{t("previewFailed", { message: previewError })}</p> : null}
      {previewError ? <Button variant="outline" onClick={onRetry}>{kit("retry")}</Button> : null}
      {saleError ? <p role="alert" className="text-body text-danger">{saleError}</p> : null}

      <div className="flex flex-col gap-2">
        <Button variant="primary" size="lg" fullWidth iconStart={Check} loading={busy} disabled={blocked} onClick={() => onSell(true)}>
          {t("confirm")}
          <span className="ms-1 hidden items-center gap-1 opacity-80 lg:inline-flex" dir="ltr"><Kbd>Ctrl</Kbd><Kbd>↵</Kbd></span>
        </Button>
        <Button variant="outline" size="md" fullWidth iconStart={Clock} loading={busy} disabled={blocked} onClick={() => onSell(false)}>
          {t("pending")}
        </Button>
      </div>
    </aside>
  );
}
