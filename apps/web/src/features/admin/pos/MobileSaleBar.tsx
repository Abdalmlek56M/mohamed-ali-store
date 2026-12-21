"use client";

import { ArrowLeft, ArrowRight, RotateCw, ShoppingBasket } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { formatEgp } from "@/lib/format";

export type SaleStep = "items" | "details" | "payment";

export function SaleBack({ step, back, busy }: { step: SaleStep; back: () => void; busy: boolean }) {
  const t = useTranslations("admin.pos.mobile");
  if (step === "items") return null;
  return (
    <span className="lg:hidden">
      <IconButton label={t(step === "details" ? "backItems" : "backDetails")} icon={ArrowLeft}
        variant="outline" flipInRtl onClick={back} disabled={busy} className="size-11" tooltipSide="bottom" />
    </span>
  );
}

interface ProgressProps {
  step: SaleStep;
  count: number;
  total: number | null;
  failed: boolean;
  busy: boolean;
  onNext: () => void;
  onRetry: () => void;
}

/** Navigate the draft only. A sale can be submitted from the payment panel. */
export function MobileSaleBar({ step, count, total, failed, busy, onNext, onRetry }: ProgressProps) {
  const t = useTranslations("admin.pos.mobile");
  const kit = useTranslations("admin.kit");
  const locale = useLocale();
  if (step === "payment") return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-md lg:hidden">
      <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 items-center gap-1.5">
          {failed && <IconButton icon={RotateCw} label={kit("retry")} className="size-11 shrink-0" variant="outline" disabled={busy} onClick={onRetry} />}
          <div role="status" aria-atomic="true" className="flex min-w-0 flex-col gap-0.5 [overflow-wrap:anywhere]">
            <span className="text-caption text-text-2">{t("count", { count })}</span>
            {total !== null ? (
              <bdi dir="ltr" className="font-price text-h3 font-bold leading-tight tabular-nums text-text">{formatEgp(total, locale)}</bdi>
            ) : <span className="text-caption text-text-2">{t(failed ? "unavailable" : "updating")}</span>}
          </div>
        </div>
        <Button variant="primary" size="lg" disabled={busy || (!count && step === "details")} iconEnd={step === "items" ? ShoppingBasket : ArrowRight}
          flipIconEnd={step === "details"} onClick={onNext} className="max-sm:px-3">
          {t(step === "items" ? "openCart" : "review")}
        </Button>
      </div>
    </div>
  );
}
