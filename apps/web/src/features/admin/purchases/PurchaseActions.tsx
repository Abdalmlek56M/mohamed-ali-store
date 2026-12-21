"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { isConflict } from "@/lib/api/conflict";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { toFormErrors } from "../kit/form-errors";
import { useToast } from "../kit/Toast";
import type { useSubmit } from "../kit/use-submit";
import { usePermissions } from "../use-permissions";
import { ReceiptBatchDialog } from "./ReceiptBatchDialog";
import { cancelPurchase, closePurchaseRemainder, createPurchase, receivePurchase, updatePurchase, type Purchase, type PurchaseReceived } from "./purchases-api";
import { hasMoney, receiptNeedsDisburse, toPurchaseRequest, type PurchaseForm } from "./purchase-rules";
import { BanIcon, BoxIcon, SaveIcon } from "@/components/ds/icons";
import { ApiError } from "@mas/api-client";
import { Button } from "../kit/Button";

/** The first thing the server said was wrong, for a toast (a field error when there is one). */
function failureMessage(error: unknown, fallback: string): string {
  const { general, fields } = toFormErrors(error, fallback);
  return general ?? Object.values(fields)[0] ?? fallback;
}

/** Save edits before receipt when allowed. A saved-only receipt skips the update. Reload on conflict. */
export function PurchaseActions({ purchase, form, dirty = false, onValidate, onCreated, submit, onUpdated, onReceived, onCancelled, onStale }: {
  purchase: Purchase | null;
  /** Null for a saved-only receipt. Never submit a restricted snapshot as an edit. */
  form: PurchaseForm | null;
  dirty?: boolean;
  /** Marks the missing fields, opens and focuses the first one; false means the form stays on screen. */
  onValidate: () => boolean;
  /** The server has the new purchase: stop and clear its draft before opening it. */
  onCreated: () => void;
  submit: ReturnType<typeof useSubmit>;
  onUpdated: (purchase: Purchase) => void;
  onReceived: (result: PurchaseReceived) => void;
  onCancelled: (purchase: Purchase) => void;
  onStale: () => void;
}) {
  const t = useTranslations("admin.purchases.actions");
  const batch = useTranslations("admin.purchases.batch");
  const commission = useTranslations("admin.commissions");
  const partial = purchase?.status === "PartiallyReceived";
  const receiptKey = useRef<string | null>(null);
  const toast = useToast();
  const router = useRouter();
  const { has } = usePermissions();
  const canSave = form !== null && has("Purchasing.CreateOrder");
  // Receiving an unedited invoice must use the saved payment, never the hidden form fields.
  const needsDisburse = canSave && dirty
    ? receiptNeedsDisburse(form.payFromCash, hasMoney(form.paymentMethod) ? Number(form.paidAmount) : 0)
    : purchase && (purchase.requiresDisbursementOnReceipt ?? receiptNeedsDisburse(purchase.payFromCash, purchase.paidAmount));
  const blocked = needsDisburse && !has("Finance.Disburse");
  const [confirm, setConfirm] = useState<"receive" | "cancel" | "batch" | null>(null);

  const guard = async <T,>(action: () => Promise<T>): Promise<T> => {
    try {
      return await action();
    } catch (error) {
      if (error instanceof ApiError && error.problem.code === "PURCHASE_LINE_LOCKED_BY_COMMISSION")
        throw new ApiError(409, { title: commission("locked") });
      if (error instanceof ApiError && error.problem.code === "IDEMPOTENCY_KEY_CONFLICT")
        throw new ApiError(409, { title: commission("keyConflict") });
      if (isConflict(error) && !(error instanceof ApiError && error.problem.code === "INSUFFICIENT_ACCOUNT_BALANCE")) onStale();
      throw error;
    }
  };

  async function saveDraft() {
    if (!canSave || !onValidate() || submit.busy) return;
    await submit.run(async () => {
      if (purchase) {
        onUpdated(await guard(() => updatePurchase(purchase.id, toPurchaseRequest(form, purchase.rowVersion))));
      } else {
        const created = await createPurchase(toPurchaseRequest(form));
        onCreated();
        router.push(`/admin/purchases/${created.id}`);
      }
    }, t("saved"));
  }

  async function receive() {
    if (!purchase || blocked || !has("Purchasing.ReceiveGoods") || !onValidate()) return;
    try {
      // Staff who can only receive cannot save the draft; they receive it as it was saved.
      const saved = canSave && dirty ? await guard(() => updatePurchase(purchase.id, toPurchaseRequest(form, purchase.rowVersion))) : purchase;
      receiptKey.current ??= crypto.randomUUID();
      const key = receiptKey.current;
      try {
        onReceived(await guard(() => receivePurchase(saved, key)));
        receiptKey.current = null;
      } catch (error) {
        if (saved !== purchase && (!isConflict(error) || (error instanceof ApiError && error.problem.code === "INSUFFICIENT_ACCOUNT_BALANCE"))) onUpdated(saved);
        throw error;
      }
      toast(t("receivedToast"));
    } catch (error) {
      const shortOfCash = error instanceof ApiError && error.problem.code === "INSUFFICIENT_ACCOUNT_BALANCE";
      toast(shortOfCash ? t("notEnoughCash") : failureMessage(error, t("failed")), "error");
      throw error;
    }
  }

  async function cancel() {
    if (!purchase) return;
    try {
      if (partial) {
        onCancelled(await closePurchaseRemainder(purchase));
        toast(batch("stopped"));
      } else {
        onCancelled(await guard(() => cancelPurchase(purchase.id, purchase.rowVersion)));
        toast(t("cancelledToast"));
      }
    } catch (error) {
      const excess = error instanceof ApiError && error.problem.code === "EXCESS_SETTLEMENT_ON_CANCEL_REMAINING";
      if (partial && !excess && isConflict(error)) onStale();
      toast(excess ? batch("excess") : failureMessage(error, t("failed")), "error");
      throw error;
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canSave ? (
        <Button variant={purchase && has("Purchasing.ReceiveGoods") ? "secondary" : "primary"} icon={SaveIcon} loading={submit.busy} onClick={() => void saveDraft()}>{t("saveDraft")}</Button>
      ) : null}
      {purchase && has("Purchasing.ReceiveGoods") && blocked && (
        <p role="status" className="m-0 w-full text-small text-text-2">{t("needsDisburse")}</p>
      )}
      {purchase && has("Purchasing.ReceiveGoods") && !blocked ? (
        <Button variant="primary" icon={BoxIcon} disabled={submit.busy} onClick={() => { if (onValidate()) setConfirm("receive"); }}>{partial ? batch("remaining") : t("receive")}</Button>
      ) : null}
      {purchase && has("Purchasing.ReceiveGoods") && !blocked && (
        purchase.keepAsBuild ? <span className="text-small text-text-2">{batch("single")}</span>
        : dirty ? <span className="text-small text-text-2">{batch("saveFirst")}</span>
        : purchase.lines.some(line => line.remainingQuantity > 0) && (
          <Button disabled={submit.busy} onClick={() => setConfirm("batch")}>{batch("pick")}</Button>
        )
      )}
      {purchase && confirm === "batch" && !blocked && !dirty && has("Purchasing.ReceiveGoods") && (
        <ReceiptBatchDialog purchase={purchase} onReceived={onReceived} onClose={() => setConfirm(null)} onStale={onStale} />
      )}
      {purchase && has("Purchasing.CreateOrder") ? (
        <Button variant="danger" icon={BanIcon} disabled={submit.busy} onClick={() => setConfirm("cancel")}>{partial ? batch("stop") : t("cancel")}</Button>
      ) : null}
      <ConfirmDialog
        open={confirm === "receive" && !blocked} title={t("receiveTitle")} body={t("receiveBody")} confirmLabel={t("receive")}
        onClose={() => setConfirm(null)} onConfirm={receive}
      />
      <ConfirmDialog
        open={confirm === "cancel"} title={partial ? batch("stop") : t("cancelTitle")} body={partial ? batch("stopBody") : t("cancelBody")} confirmLabel={partial ? batch("stop") : t("cancel")} danger
        onClose={() => setConfirm(null)} onConfirm={cancel}
      />
    </div>
  );
}
