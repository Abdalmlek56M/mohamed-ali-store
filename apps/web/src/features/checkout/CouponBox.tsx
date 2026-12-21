"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { TextField } from "@/components/ds/TextField";
import { ICON_STROKE } from "@/components/ds/variants";
import { useCouponProblemText } from "@/lib/coupon-problem-text";
import type { CheckoutCoupon } from "./use-checkout-coupon";

export function CouponBox({ coupon }: { coupon: CheckoutCoupon }) {
  const t = useTranslations("checkout.coupon");
  const problemText = useCouponProblemText();
  const [draft, setDraft] = useState("");
  const { applied, problem, failed, checking, needsPhone } = coupon;

  if (checking || needsPhone) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-small text-text">
        <span role="status">{t(needsPhone ? "finishPhone" : "checking")}</span>
        <IconButton icon={X} label={t("remove", { code: coupon.code })} size="sm" onClick={coupon.remove} />
      </div>
    );
  }

  if (coupon.review) {
    return (
      <div className="flex flex-col gap-2 rounded-xl bg-surface-2 p-3 text-small">
        <p role="alert">{problem ? problemText(problem) : t("changed")}</p>
        <Button type="button" variant="outline" onClick={problem ? coupon.remove : coupon.accept}>
          {problem ? t("without") : t("accept")}
        </Button>
      </div>
    );
  }

  if (applied) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-sm bg-success-soft px-3 py-2 text-body">
        <span className="flex min-w-0 flex-wrap items-center gap-2 text-text">
          <Check className="size-4 shrink-0 text-success" strokeWidth={ICON_STROKE} aria-hidden="true" />
          {coupon.rechecked ? t("rechecked") : t("applied")}
          <b dir="ltr" className="font-price tabular-nums">{applied.code}</b>
        </span>
        <IconButton icon={X} label={t("remove", { code: applied.code })} size="sm" onClick={() => { setDraft(""); coupon.remove(); }} />
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2">
      <TextField
        wrapperClassName="flex-1" label={t("label")} name="couponCode" dir="ltr" value={draft} maxLength={30} autoComplete="off" placeholder={t("placeholder")}
        onChange={(event) => { coupon.remove(); setDraft(event.target.value.toUpperCase()); }}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (draft.trim()) coupon.apply(draft);
        }}
        error={problem ? problemText(problem) : failed ? t("failed") : undefined}
      />
      <Button type="button" variant="outline" className="mt-6.5" disabled={!draft.trim()} onClick={() => coupon.apply(draft)}>
        {t("apply")}
      </Button>
      {failed ? <IconButton icon={X} label={t("remove", { code: coupon.code })} onClick={coupon.remove} /> : null}
    </div>
  );
}
