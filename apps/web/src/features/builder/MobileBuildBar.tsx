"use client";

import { ChevronUp, MessageCircle, ShoppingCart, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AnimatedPrice } from "@/components/ds/AnimatedPrice";
import { Button } from "@/components/ds/Button";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { fillTemplate, NEW_TAB, whatsAppUrl } from "@/lib/contact";
import { formatEgp } from "@/lib/format";
import { partsSummaryText, type Evaluation } from "./builder-summary";
import { buildStatus, shouldHideMobileBuildBar, type CompatibilityStatus } from "./builder-view-rules";
import { useAddAll } from "./use-add-all";

interface MobileBuildBarProps {
  evaluation: Evaluation;
  slotCount: number;
  slotNames: Readonly<Record<string, string>>;
  whatsApp: { number: string | null; template: string };
  shareLink: string;
  checking: boolean;
  checkFailed: boolean;
  onRetry: () => void;
  onOpenSummary: () => void;
}

const DOT_COLOR: Record<CompatibilityStatus, string> = {
  none: "bg-border-strong",
  ok: "bg-success",
  warning: "bg-warning",
  conflict: "bg-danger"
};

/**
 * The phone's 2-tier floating dock:
 * - Top unmistakable summary strip: status dot, filled count, wattage, and clear "Full Summary · Quote · Share" button.
 * - Bottom action row: animated total price + direct WhatsApp CTA + primary "Add All to Cart" CTA so customers never miss WhatsApp or summary tools.
 */
export function MobileBuildBar({
  evaluation,
  slotCount,
  slotNames,
  whatsApp,
  shareLink,
  checking,
  checkFailed,
  onRetry,
  onOpenSummary
}: MobileBuildBarProps) {
  const t = useTranslations("builder.summary");
  const ta = useTranslations("builder.actions");
  const tc = useTranslations("ds");
  const locale = useLocale();
  const addAll = useAddAll(evaluation);
  const [footerInView, setFooterInView] = useState(false);
  const canOrder = evaluation.canOrder && !checking;
  const status = buildStatus(evaluation);
  const filled = new Set(evaluation.parts.map((part) => part.slot)).size;

  const waMessage = [
    fillTemplate(whatsApp.template, {
      item: ta("whatsAppItem"),
      price: formatEgp(evaluation.total, locale),
      link: shareLink
    }) || ta("whatsAppFallback"),
    partsSummaryText(evaluation.parts, slotNames, (condition) => (condition === "New" ? tc("new") : tc("used")))
  ].join("\n");

  useEffect(() => {
    const footer = document.getElementById("site-footer");
    if (!footer) return;
    let intersecting = false;
    const sync = () => {
      const top = footer.getBoundingClientRect().top;
      setFooterInView(shouldHideMobileBuildBar(intersecting, window.scrollY, top, window.innerHeight));
    };
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = Boolean(entry?.isIntersecting);
      sync();
    });
    observer.observe(footer);
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  if (checkFailed || checking) {
    return (
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-2 border-t border-border bg-surface p-3 pb-safe shadow-lg lg:hidden">
        <span role="status" className="text-small text-text">{t(checkFailed ? "checkFailed" : "checking")}</span>
        {checkFailed ? <Button className="shrink-0" variant="outline" onClick={onRetry}>{t("retryCheck")}</Button> : null}
      </div>
    );
  }
  if (evaluation.parts.length === 0) return null;

  return (
    <div
      aria-hidden={footerInView}
      inert={footerInView}
      className={cx(
        "fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 border-t border-border bg-surface/96 px-3.5 pt-2.5 pb-safe shadow-xl backdrop-blur-md transition-transform duration-200 ease-standard motion-reduce:transition-none lg:hidden",
        footerInView ? "translate-y-full" : "translate-y-0"
      )}
    >
      {/* Top unmistakable summary trigger strip */}
      <button
        type="button"
        onClick={onOpenSummary}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary-soft/60 px-3 py-1.5 text-start transition-colors hover:bg-primary-soft active:scale-[0.99]"
      >
        <span className="flex min-w-0 items-center gap-2 text-caption font-bold text-text">
          <span aria-hidden="true" className={cx("size-2.5 shrink-0 rounded-full", DOT_COLOR[status])} />
          <SlidersHorizontal className="size-3.5 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span className="truncate">{t("viewSummary")}</span>
          <span
            dir="ltr"
            style={{ direction: "ltr", unicodeBidi: "bidi-override" }}
            className="shrink-0 rounded-full bg-surface px-1.5 py-0.5 font-price text-[11px] font-bold text-link tabular-nums ring-1 ring-border/70"
          >
            {filled}/{slotCount}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-link">
          <ChevronUp className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>
      </button>

      {/* Bottom primary action row: Total + Direct WhatsApp + Add All */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <AnimatedPrice amount={evaluation.total} size="md" />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {whatsApp.number ? (
            <Button
              href={whatsAppUrl(whatsApp.number, waMessage)}
              {...NEW_TAB}
              variant="whatsapp"
              size="md"
              iconStart={MessageCircle}
              aria-label={ta("whatsApp")}
              className="min-h-[44px] rounded-xl px-3"
            >
              <span className="hidden xs:inline">{ta("whatsApp")}</span>
            </Button>
          ) : null}
          <Button
            size="md"
            iconStart={ShoppingCart}
            disabled={!canOrder}
            onClick={addAll}
            className="min-h-[44px] rounded-xl px-4"
          >
            {ta("addAllShort")}
          </Button>
        </div>
      </div>
    </div>
  );
}
