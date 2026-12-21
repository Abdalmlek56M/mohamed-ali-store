"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ShieldCheck } from "lucide-react";
import { formatDateTime, formatEgp } from "@/lib/format";
import { isConflict } from "@/lib/api/conflict";
import { Button } from "../kit/Button";
import { useStepUp } from "../kit/StepUpDialog";
import { TextAreaField } from "../kit/TextAreaField";
import { useToast } from "../kit/Toast";
import { approvalRequest } from "./offer-rules";
import { approveCostImpact, needsCostPreview, previewCostImpact, type CostImpact, type Offer } from "./offers-api";

export function CostApproval({ offer, onSaved, onStale, onReview, onRecheck, rechecking }: {
  rechecking: boolean;
  onRecheck: () => void;
  onReview: (required: boolean) => void;
  offer: Offer; onSaved: (value: Offer) => void; onStale: () => void;
}) {
  const t = useTranslations("admin.offers.loss");
  const locale = useLocale();
  const toast = useToast();
  const step = useStepUp();
  const [impact, setImpact] = useState<CostImpact | null>(null);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const egp = (amount: number) => formatEgp(amount, locale);

  function stale() {
    setImpact(null);
    setError(t("stale"));
    onStale();
  }

  const requested = useRef(false);
  const refreshPreview = useEffectEvent(() => { void preview(); });
  useEffect(() => {
    if (!rechecking || requested.current) return;
    requested.current = true;
    refreshPreview();
  }, [rechecking]);

  async function preview() {
    setLoading(true);
    setImpact(null);
    setReason("");
    setError("");
    try {
      const view = await previewCostImpact(offer.id);
      if (offer.id !== view.offerId || offer.rowVersion !== view.rowVersion || view.status !== "Draft") stale();
      else {
        onReview(!view.alreadyApproved && view.items.length > 0);
        setImpact(view);
      }
    } catch {
      setError(t("failed"));
    } finally {
      setLoading(false);
    }
  }

  function approve() {
    const body = impact && approvalRequest(offer, impact, reason, Date.now());
    if (!body) return stale();
    step.confirm(async headers => {
      try {
        const result = await approveCostImpact(offer.id, body, headers);
        setImpact(null);
        onSaved(result);
        toast(t("done"));
      } catch (err) {
        if (needsCostPreview(err)) {
          onRecheck();
          return;
        }
        if (isConflict(err)) {
          stale();
          return;
        }
        throw err;
      }
    });
  }

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-surface-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body font-semibold">{t("title")}</h3>
        <Button icon={ShieldCheck} loading={loading} onClick={preview}>{t("preview")}</Button>
      </div>
      {offer.belowCostApproved && !rechecking && (impact?.alreadyApproved ?? true) && <p className="text-small text-text-2">{t("approved")} <span dir="auto">{offer.belowCostApprovalReason}</span></p>}
      {error && <p role="alert" className="text-small text-danger">{error}</p>}
      {impact && (impact.items.length === 0 ? <p role="status">{t("none")}</p> : (
        <>
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-surface p-3">
            <div><p className="text-caption text-text-2">{t("units")}</p><strong>{impact.totalAffectedUnits}</strong></div>
            <div><p className="text-caption text-text-2">{t("risk")}</p><strong className="break-words font-price text-danger">{egp(impact.totalMaxExposure)}</strong></div>
          </div>
          <p className="text-small">{formatDateTime(impact.startsAtUtc, locale)} – {impact.endsAtUtc && formatDateTime(impact.endsAtUtc, locale)}</p>
          {impact.hasPartnerFinancedUnits && <p role="alert" className="rounded-lg border border-danger p-3 text-small font-semibold text-danger">{t("partner")}</p>}
          <ul className="grid max-h-72 list-none gap-2 overflow-y-auto p-0">
            {impact.items.map(item => (
              <li key={item.itemKind + item.targetId} className="min-w-0 rounded-lg bg-surface p-3 text-small">
                <strong dir="auto" className="break-words">{item.targetName}</strong>
                <p>{t("price", { sale: egp(item.offerPrice), cost: egp(item.maxUnitCost) })}</p>
                <p>{t("item", { units: item.affectedUnitsCount, total: item.availableUnits, loss: egp(item.maxTotalExposure) })}</p>
                {item.partnerFinancedUnitsCount > 0 && <p className="text-danger">{t("funded", { count: item.partnerFinancedUnitsCount })}</p>}
              </li>
            ))}
          </ul>
          <p className="text-caption text-text-2">{t("scope")}</p>
          <TextAreaField label={t("reason")} name="approvalReason" value={reason} maxLength={500} onChange={setReason} rows={2} />
          <Button variant="danger" disabled={!impact.hasBoundedWindow || !impact.scopeHash || reason.trim().length < 5} onClick={approve}>
            {t("approve")}
          </Button>
        </>
      ))}
      {step.dialog}
    </section>
  );
}
