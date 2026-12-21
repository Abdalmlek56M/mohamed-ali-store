"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { ApiError } from "@mas/api-client";
import { RefreshCw, ScanBarcode } from "lucide-react";
import { IconButton } from "@/components/ds/IconButton";
import { Button } from "../kit/Button";
import { TextField } from "../kit/TextField";
import { useAdminQuery } from "../kit/use-admin-query";
import { useSubmit } from "../kit/use-submit";
import { usePermissions } from "../use-permissions";
import { setUnitSerial } from "../inventory/inventory-api";
import { fetchOrder, isSerialConflict, type Order } from "./orders-api";
import { serialReview, serialState, validSerialReason } from "./serial-review-rules";

/** One order-detail read, independent of item count. Hidden serials are not missing serials. */
export function useSerialReview(order: Order | null, active: boolean, busy: boolean) {
  const t = useTranslations("admin.serialReview");
  const { has } = usePermissions();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [serials, setSerials] = useState<Record<string, string>>({});
  const submit = useSubmit();
  const visible = has("Inventory.ViewSerials");
  const mayRead = has("Sales.ViewOrders");
  const id = order?.id;
  const load = useCallback((signal: AbortSignal) => fetchOrder(id!, signal), [id]);
  const { state, retry } = useAdminQuery(active && mayRead && id ? load : null);
  const [rejected, setRejected] = useState<ReadonlySet<string>>(new Set());
  // Keep draft reasons and operator notes in place when the owner changes policy mid-sale.
  function handleConflict(error: unknown) {
    if (!isSerialConflict(error)) return false;
    const ids = error.problem.missingUnitIds;
    setRejected(new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []));
    retry();
    return true;
  }
  const base = { exceptions: [], refresh: retry, handleConflict };
  if (!active || !order) return { ...base, ready: true, panel: null };
  if (!mayRead) return { ...base, ready: false, panel: <p role="status" className="text-small text-warning">{t("restricted")}</p> };
  if (state.status !== "ready" || !state.data.units.length) return {
    ...base, ready: false,
    panel: state.status === "loading" ? <p role="status">{t("loading")}</p> : (
      <div role="alert">{t("failed")} <Button type="button" onClick={retry}>{t("retry")}</Button></div>
    )
  };
  const { units, serialSummary } = state.data;
  // Retain the existing review requirement for older responses without a policy.
  const required = serialSummary?.requireSerialOrReasonOnDelivery ?? true;
  const positions = new Map(units.map((unit, index) => [unit.unitId, index + 1]));
  const review = serialReview(units, reasons, visible, required, serials);
  const canSave = has("Inventory.StockAdjust");
  const locked = busy || submit.busy;
  const recorded = units.filter(unit => serialState(unit, visible) === "Present");
  const panel = (
    <section aria-label={t("title")} className="min-w-0 space-y-3 rounded-xl border border-border p-3 text-small">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold"><ScanBarcode size={18} aria-hidden />{t("title")}</h3>
        <IconButton icon={RefreshCw} label={t("retry")} disabled={locked} onClick={retry} />
      </div>
      {review.unknown && <p role="alert" className="text-warning">{t("restricted")}</p>}
      {review.missing.length ? <>
        <p role="status" className="m-0 text-warning">{t(required ? "missing" : "optional", { count: review.missing.length })}</p>
        {review.missing.map(unit => {
          const id = unit.unitId;
          const editable = canSave && unit.serialEditable === true;
          const reason = reasons[id];
          const absent = reason !== undefined;
          const serial = serials[id]?.trim() ?? "";
          const invalid = absent && !validSerialReason(reason);
          const needsReason = required && rejected.has(id) && (!absent || invalid);
          return (
            <fieldset key={id} disabled={locked} className="min-w-0 space-y-2 border-t border-border pt-2">
              <legend className="max-w-full font-medium [overflow-wrap:anywhere]">
                {t("unit", { index: positions.get(id)! })} · <bdi>{unit.name}</bdi>
              </legend>
              {needsReason && <p role="alert" className="m-0 text-danger">{t("needed")}</p>}
              {!absent && !editable && <p className="text-caption text-text-2">{t(canSave ? "locked" : "ask")}</p>}
              {!absent && editable && <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-auto basis-44">
                  <TextField label={t("serial")} name={"serial-" + id} ltr value={serials[id] ?? ""} maxLength={64}
                    onChange={value => setSerials(old => ({ ...old, [id]: value }))} />
                </div>
                <Button type="button" disabled={!serial} onClick={() => void submit.run(async () => {
                  const current = await fetchOrder(order.id);
                  const target = current.units.find(row => row.unitId === id);
                  if (!target?.serialEditable || target.serialState !== "Missing" || current.order.rowVersion !== order.rowVersion) {
                    retry();
                    throw new ApiError(409, { title: t("changed") });
                  }
                  await setUnitSerial(id, serial);
                  setSerials(old => ({ ...old, [id]: "" }));
                  retry();
                }, t("recorded"))}>{t("save")}</Button>
              </div>}
              <label className="flex min-h-11 cursor-pointer items-center gap-2">
                <input type="checkbox" className="size-5 accent-primary" checked={absent} disabled={!!serial}
                  onChange={() => setReasons(old => {
                    const next = { ...old };
                    if (absent) delete next[id]; else next[id] = "";
                    return next;
                  })} />
                {t("absent")}
              </label>
              {absent && <TextField label={t("reason")} required maxLength={500} name={"reason-" + id} value={reasons[id] ?? ""}
                error={invalid && reason ? t("invalid") : undefined}
                onChange={value => setReasons(old => ({ ...old, [id]: value }))} />}
            </fieldset>
          );
        })}
      </> : !review.unknown && <p className="m-0 text-success">{t("saved")}</p>}
      {recorded.length > 0 && <details>
        <summary className="cursor-pointer py-2">{t("review")}</summary>
        {recorded.map(unit => <p key={unit.unitId} className="[overflow-wrap:anywhere]">
          <bdi>{unit.name}</bdi> · <bdi dir="ltr" className="font-mono">{unit.serialNumber}</bdi>
        </p>)}
      </details>}
      {submit.errors.general && <p role="alert" className="text-danger">{submit.errors.general}</p>}
      {submit.dialog}
    </section>
  );
  return { ready: review.complete && !locked, exceptions: review.exceptions, panel, refresh: retry, handleConflict };
}
