"use client";

import { ChevronUp, ShoppingCart } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AnimatedPrice } from "@/components/ds/AnimatedPrice";
import { Button } from "@/components/ds/Button";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import type { Evaluation } from "./builder-summary";
import { compatibilityStatus, type CompatibilityStatus } from "./builder-view-rules";
import { useAddAll } from "./use-add-all";

interface MobileBuildBarProps {
  evaluation: Evaluation;
  slotCount: number;
  checking: boolean;
  onOpenSummary: () => void;
}

const DOT_COLOR: Record<CompatibilityStatus, string> = {
  none: "bg-border-strong",
  ok: "bg-success",
  warning: "bg-warning",
  conflict: "bg-danger"
};

/** The phone's bottom bar: compatibility dot, filled slots, animated total (opens the summary drawer), and "Add All to Cart". */
export function MobileBuildBar({ evaluation, slotCount, checking, onOpenSummary }: MobileBuildBarProps) {
  const t = useTranslations("builder.summary");
  const ta = useTranslations("builder.actions");
  const addAll = useAddAll(evaluation);
  const [footerInView, setFooterInView] = useState(false);
  const canOrder = evaluation.canOrder && !checking;
  const status = compatibilityStatus(evaluation);
  const filled = new Set(evaluation.parts.map((part) => part.slot)).size;

  useEffect(() => {
    const footer = document.getElementById("site-footer");
    if (!footer) return;
    const observer = new IntersectionObserver(([entry]) => setFooterInView(Boolean(entry?.isIntersecting)));
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  if (evaluation.parts.length === 0) return null;

  return (
    <div
      aria-hidden={footerInView}
      inert={footerInView}
      className={cx(
        "fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-border bg-surface/95 px-4 pt-3 pb-safe shadow-lg backdrop-blur-md transition-transform duration-200 ease-standard motion-reduce:transition-none lg:hidden",
        footerInView ? "translate-y-full" : "translate-y-0"
      )}
    >
      <button type="button" onClick={onOpenSummary} className="flex min-h-[44px] min-w-0 flex-1 flex-col items-start justify-center rounded-sm text-start">
        <span className="flex items-center gap-1.5 text-caption text-text-2">
          <span aria-hidden="true" className={cx("size-2 shrink-0 rounded-full", DOT_COLOR[status])} />
          <span className="truncate">{t("viewSummary")}</span>
          <span className="font-price text-[11px] font-semibold text-text-3 tabular-nums">
            (<bdi>{filled}</bdi>/<bdi>{slotCount}</bdi>)
          </span>
          <ChevronUp className="size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>
        <AnimatedPrice amount={evaluation.total} size="md" />
      </button>
      <Button
        size="lg"
        iconStart={ShoppingCart}
        disabled={!canOrder}
        onClick={addAll}
        className="min-h-[44px] shrink-0 rounded-xl"
      >
        {ta("addAllShort")}
      </Button>
    </div>
  );
}
