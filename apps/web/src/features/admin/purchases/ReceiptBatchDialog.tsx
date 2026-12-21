"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ApiError } from "@mas/api-client";
import { isConflict } from "@/lib/api/conflict";
import { Button } from "../kit/Button";
import { Dialog } from "../kit/Dialog";
import { TextAreaField } from "../kit/TextAreaField";
import { TextField } from "../kit/TextField";
import { usePermissions } from "../use-permissions";
import { receivePurchase, type Purchase, type PurchaseReceived } from "./purchases-api";
import { planReceipt, type BatchInputs } from "./receipt-rules";

export function ReceiptBatchDialog({ purchase, onReceived, onClose, onStale }: {
  purchase: Purchase; onReceived: (result: PurchaseReceived) => void; onClose: () => void; onStale: () => void;
}) {
  const messages = useTranslations("admin.commissions");
  const t = useTranslations("admin.purchases.batch");
  const actions = useTranslations("admin.purchases.actions");
  const { has } = usePermissions();
  const [inputs, setInputs] = useState<BatchInputs>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const lines = purchase.lines.filter(line => line.remainingQuantity > 0);
  const plan = planReceipt(lines, inputs);

  async function receive() {
    if (busy || !plan.valid) return;
    const signature = JSON.stringify(plan.lines);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      onReceived(await receivePurchase(purchase, attempt.current.key, plan.lines));
      onClose();
    } catch (reason) {
      if (reason instanceof ApiError && reason.problem.code === "INSUFFICIENT_ACCOUNT_BALANCE") setError(actions("notEnoughCash"));
      else if (reason instanceof ApiError && reason.problem.code === "IDEMPOTENCY_KEY_CONFLICT") setError(messages("keyConflict"));
      else if (isConflict(reason)) onStale();
      else setError(reason instanceof ApiError && reason.status < 500 ? reason.problem.title || t("failed") : t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open title={t("pick")} onClose={() => { if (!busy) onClose(); }}>
      <div className="flex min-w-0 flex-col gap-3">
        <p className="m-0 text-small text-text-2">{t("hint")}</p>
        {purchase.status === "Draft" && (purchase.requiresDisbursementOnReceipt || (purchase.tradeInValue ?? 0) > 0) &&
          <p className="m-0 rounded-xl bg-primary-soft p-3 text-small">{t("first")}</p>}
        <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
          {lines.map(line => {
            const input = inputs[line.id] ?? { quantity: "", serials: "" };
            const update = (patch: Partial<typeof input>) => {
              setInputs(prev => ({ ...prev, [line.id]: { ...input, ...patch } }));
              setError("");
            };
            const issue = plan.errors.get(line.id);
            return (
              <div key={line.id} className="flex min-w-0 flex-col gap-3 rounded-xl bg-surface-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-small">
                  <bdi className="font-semibold [overflow-wrap:anywhere]">{line.modelName}</bdi>
                  <span className="text-text-2">{t("left", { count: line.remainingQuantity })}</span>
                </div>
                <TextField type="number" step="1" name={line.id} label={t("quantity")} value={input.quantity}
                  onChange={quantity => update({ quantity })} error={issue === "invalidQuantity" ? t(issue) : undefined} />
                {has("Inventory.ViewSerials") && (Number(input.quantity) > 0 || input.serials) && (
                  <TextAreaField name={line.id + "-serials"} dir="ltr" label={t("serials")} value={input.serials} rows={2}
                    onChange={serials => update({ serials })} error={issue && issue !== "invalidQuantity" ? t(issue) : undefined} />
                )}
              </div>
            );
          })}
        </fieldset>
        {error && <p role="alert" className="m-0 text-small text-danger">{error}</p>}
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-surface py-2">
          <Button variant="ghost" disabled={busy} onClick={onClose}>{t("back")}</Button>
          <Button variant="primary" loading={busy} disabled={!plan.valid} onClick={() => void receive()}>{t("submit", { count: plan.count })}</Button>
        </div>
      </div>
    </Dialog>
  );
}
