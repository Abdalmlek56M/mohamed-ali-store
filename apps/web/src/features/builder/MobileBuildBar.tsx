"use client";

import { ChevronUp, ShoppingCart } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { Price } from "@/components/ds/Price";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import type { Evaluation } from "./builder-summary";
import { useAddAll } from "./use-add-all";

interface MobileBuildBarProps {
  evaluation: Evaluation;
  checking: boolean;
  onOpenSummary: () => void;
}

/** The phone's bottom bar: the total (it opens the summary) and "Add All to Cart". It steps aside once the footer is on screen. */
export function MobileBuildBar({ evaluation, checking, onOpenSummary }: MobileBuildBarProps) {
  const t = useTranslations("builder.summary");
  const ta = useTranslations("builder.actions");
  const addAll = useAddAll(evaluation);
  const [footerInView, setFooterInView] = useState(false);
  const canOrder = evaluation.canOrder && !checking;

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
        "fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-border bg-surface px-4 pt-3 pb-safe shadow-lg transition-transform duration-200 ease-standard motion-reduce:transition-none lg:hidden",
        footerInView ? "translate-y-full" : "translate-y-0"
      )}
    >
      <button type="button" onClick={onOpenSummary} className="flex min-w-0 flex-1 flex-col items-start rounded-sm text-start">
        <span className="flex items-center gap-1 text-caption text-text-2">
          {t("viewSummary")}
          <ChevronUp className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>
        <Price amount={evaluation.total} size="md" />
      </button>
      <Button
        size="lg"
        iconStart={ShoppingCart}
        disabled={!canOrder}
        onClick={addAll}
        className="shrink-0"
      >
        {ta("addAllShort")}
      </Button>
    </div>
  );
}
