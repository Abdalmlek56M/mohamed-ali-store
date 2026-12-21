"use client";

import { ApiError } from "@mas/api-client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { FormMessage } from "../kit/PageHeader";
import { toFormErrors } from "../kit/form-errors";
import { useToast } from "../kit/Toast";
import { useSubmit } from "../kit/use-submit";
import { cancelOffer, needsCostPreview, publishOffer, unpublishOffer, type Offer } from "./offers-api";
import { offerStatusKey, type OfferStatusKey } from "./offer-rules";
import { isConflict } from "@/lib/api/conflict";
import { BanIcon, UndoIcon, UploadIcon } from "@/components/ds/icons";
import { StatusBadge } from "@/components/ds/StatusBadge";
import type { StatusTone } from "@/components/ds/status-badge-rules";
import { Button } from "../kit/Button";

const TONES: Record<OfferStatusKey, StatusTone> = { Draft: "neutral", Published: "success", Cancelled: "danger", Other: "neutral" };

export function OfferStatusBadge({ status }: { status: string }) {
  const t = useTranslations("admin.offers.statuses");
  const key = offerStatusKey(status);
  return <StatusBadge tone={TONES[key]}>{t(key)}</StatusBadge>;
}

/** Publish / unpublish / cancel an offer. */
export function OfferActions({ offer, onSaved, onStale, onRecheck, dirty }: { onRecheck: () => void; dirty: boolean; offer: Offer; onSaved: (offer: Offer) => void; onStale: () => void }) {
  const t = useTranslations("admin.offers.actions");
  const submit = useSubmit();
  const toast = useToast();
  const [needsApproval, setNeedsApproval] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  async function publish() {
    setNeedsApproval(false);
    await submit.run(async () => {
      try {
        onSaved(await publishOffer(offer.id, offer.rowVersion));
      } catch (error) {
        if (error instanceof ApiError && "code" in error.problem && error.problem.code === "BELOW_COST_APPROVAL_REQUIRED") {
          setNeedsApproval(true);
        }
        if (needsCostPreview(error)) onRecheck();
        else if (isConflict(error)) onStale();
        throw error;
      }
    }, t("published"));
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <OfferStatusBadge status={offer.status} />
        {offer.status !== "Published" && offer.status !== "Cancelled" ? (
          <Button variant="primary" icon={UploadIcon} disabled={dirty} loading={submit.busy} onClick={() => void publish()}>{t("publish")}</Button>
        ) : null}
        {offer.status === "Published" ? (
          <Button icon={UndoIcon} onClick={() => setUnpublishing(true)}>{t("unpublish")}</Button>
        ) : null}
        {offer.status !== "Cancelled" ? (
          <Button variant="danger" icon={BanIcon} onClick={() => setCancelling(true)}>{t("cancel")}</Button>
        ) : null}
      </div>
      <FormMessage message={needsApproval ? t("approvalRequired") : submit.errors.general} />
      {submit.dialog}
      <ConfirmDialog
        open={unpublishing} title={t("unpublish")} body={t("unpublishBody")} confirmLabel={t("unpublish")} danger
        onClose={() => setUnpublishing(false)}
        onConfirm={async () => {
          try { onSaved(await unpublishOffer(offer.id, offer.rowVersion)); toast(t("unpublished")); }
          catch (error) { if (isConflict(error)) onStale(); toast(toFormErrors(error, t("failed")).general ?? t("failed"), "error"); throw error; }
        }}
      />
      <ConfirmDialog
        open={cancelling} title={t("cancel")} body={t("cancelBody")} confirmLabel={t("cancel")} danger
        onClose={() => setCancelling(false)}
        onConfirm={async () => {
          try { onSaved(await cancelOffer(offer.id, offer.rowVersion)); toast(t("cancelled")); }
          catch (error) { if (isConflict(error)) onStale(); toast(toFormErrors(error, t("failed")).general ?? t("failed"), "error"); throw error; }
        }}
      />
    </div>
  );
}
