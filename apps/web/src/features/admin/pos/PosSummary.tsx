"use client";

import { Check, Clock } from "lucide-react";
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
    <div className="flex items-baseline justify-between gap-3 text-body">
      <dt className="text-text-2">{label}</dt>
      <dd dir="ltr" className={`m-0 text-end font-price font-semibold ${tone === "danger" ? "text-danger" : "text-text"}`}>{value}</dd>
    </div>
  );
}

/** The sticky checkout panel: the big total, what the server priced (cost and profit only when the staff may see them), the payment, warnings and the two sell buttons. */
export function PosSummary({ lineCount, preview, previewError, onRetry, busy, saleError, onSell, couponCode, onCouponCode, children }: PosSummaryProps) {
  const t = useTranslations("admin.pos.summary");
  const kit = useTranslations("admin.kit");
  const locale = useLocale();
  const egp = (amount: number) => formatEgp(amount, locale);
  const problemText = useCouponProblemText();
  const coupon = preview?.coupon ?? null;

  return (
    <aside aria-label={t("title")} className="flex flex-col gap-4 rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-border/60">
      <div className="flex flex-col gap-1.5 rounded-2xl bg-bar p-4 text-on-bar shadow-xs">
        <span className="text-small text-on-bar-2">{t("total")}</span>
        <span dir="ltr" className="font-price text-[2rem] font-bold leading-none text-start">
          {preview === null ? "—" : egp(preview.total)}
        </span>
        <span className="text-caption text-on-bar-2">
          {previewError ? null : preview === null ? (lineCount === 0 ? t("empty") : t("calculating")) : `${t("lines")}: ${lineCount}`}
        </span>
      </div>

      {preview !== null ? (
        <dl className="m-0 flex flex-col gap-1.5">
          <Row label={t("sale")} value={egp(preview.linesTotal)} />
          {preview.discount > 0 ? <Row label={t("discount")} value={`− ${egp(preview.discount)}`} /> : null}
          {coupon && !coupon.problem ? <Row label={t("couponDiscount", { code: coupon.code ?? "" })} value={`− ${egp(coupon.discount)}`} /> : null}
          {preview.deliveryFee > 0 ? <Row label={t("delivery")} value={egp(preview.deliveryFee)} /> : null}
          {preview.costTotal !== null ? <Row label={t("cost")} value={egp(preview.costTotal)} /> : null}
          {preview.profit !== null ? <Row label={t("profit")} value={egp(preview.profit)} tone={preview.profit < 0 ? "danger" : undefined} /> : null}
          {PARTNERS_ENABLED ? (preview.partnerShares ?? []).map((share) => (
            <Row key={share.partnerId} label={joinValues([t("partners"), share.partnerName], locale)} value={egp(share.amount)} />
          )) : null}
        </dl>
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
        <Button variant="primary" size="lg" fullWidth iconStart={Check} loading={busy} disabled={!preview} onClick={() => onSell(true)}>
          {t("confirm")}
          <span className="ms-1 hidden items-center gap-1 opacity-80 lg:inline-flex" dir="ltr"><Kbd>Ctrl</Kbd><Kbd>↵</Kbd></span>
        </Button>
        <Button variant="outline" size="md" fullWidth iconStart={Clock} loading={busy} disabled={!preview} onClick={() => onSell(false)}>
          {t("pending")}
        </Button>
      </div>
    </aside>
  );
}
