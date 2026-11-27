"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { TextField } from "@/components/ds/TextField";
import { ICON_STROKE } from "@/components/ds/variants";
import { useCouponProblemText } from "@/lib/coupon-problem-text";
import { checkCoupon } from "./coupon-api";

export interface AppliedCoupon {
  code: string;
  discount: number;
}

interface CouponBoxProps {
  /** The order total the code is checked against (before the coupon). */
  orderTotal: number;
  /** The phone of the order when it is filled and valid. */
  phone: string | null;
  applied: AppliedCoupon | null;
  /** A refusal to show (a problem code from the check or from the order), or null. */
  problem: string | null;
  onApplied: (coupon: AppliedCoupon) => void;
  onRemoved: () => void;
  onProblem: (problem: string | null) => void;
}

/** The coupon field in the order summary: type a code and press apply, then the applied code with a remove button. */
export function CouponBox({ orderTotal, phone, applied, problem, onApplied, onRemoved, onProblem }: CouponBoxProps) {
  const t = useTranslations("checkout.coupon");
  const problemText = useCouponProblemText();
  const [draft, setDraft] = useState("");
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);

  async function apply() {
    const code = draft.trim();
    if (!code || checking) return;
    setChecking(true);
    setFailed(false);
    onProblem(null);
    try {
      const answer = await checkCoupon(code, orderTotal, phone);
      if (answer.problem) onProblem(answer.problem);
      else {
        onApplied({ code: answer.code ?? code.toUpperCase(), discount: answer.discount });
        setDraft("");
      }
    } catch {
      setFailed(true);
    } finally {
      setChecking(false);
    }
  }

  if (applied) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-sm bg-success-soft px-3 py-2 text-body">
        <span className="flex min-w-0 flex-wrap items-center gap-2 text-text">
          <Check className="size-4 shrink-0 text-success" strokeWidth={ICON_STROKE} aria-hidden="true" />
          {t("applied")}
          <b dir="ltr" className="font-price tabular-nums">{applied.code}</b>
        </span>
        <IconButton icon={X} label={t("remove", { code: applied.code })} size="sm" onClick={onRemoved} />
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2">
      <TextField
        wrapperClassName="flex-1" label={t("label")} name="couponCode" dir="ltr" value={draft} maxLength={30} autoComplete="off" placeholder={t("placeholder")}
        onChange={(event) => setDraft(event.target.value.toUpperCase())}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          void apply();
        }}
        error={problem ? problemText(problem) : failed ? t("failed") : undefined}
      />
      <Button type="button" variant="outline" className="mt-6.5" disabled={!draft.trim()} loading={checking} onClick={() => void apply()}>
        {t("apply")}
      </Button>
    </div>
  );
}
