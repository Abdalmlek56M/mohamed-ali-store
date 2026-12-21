"use client";

import { ApiError } from "@mas/api-client";

import { UserPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { formatEgp } from "@/lib/format";
import { IconButton } from "@/components/ds/IconButton";
import { Button } from "../kit/Button";
import { Dialog } from "../kit/Dialog";
import { SelectField } from "../kit/SelectField";
import { TextField } from "../kit/TextField";
import { useAdminQuery } from "../kit/use-admin-query";
import { useToast } from "../kit/Toast";
import { usePermissions } from "../use-permissions";
import { fetchPurchase, type Purchase, type PurchaseLineView } from "../purchases/purchases-api";
import { fetchStockItem } from "../inventory/inventory-api";
import { BeneficiaryDialog } from "./BeneficiaryDialog";
import { amountInput, bases, commissionTerms, commissionUnitLabel, costBasis, type Basis } from "./commission-rules";
import { beneficiaries, createAgreement, preview, type Preview, type Proposal } from "./commissions-api";

type ReturnedUnit = { id: string; stockItemId: string; model: string; code: string; rowVersion: number; price: number; cost: number | null };
type Target = { purchase: Purchase; lines: PurchaseLineView[]; unit?: never } |
  { unit: ReturnedUnit; purchase?: never; lines?: never };

export function AgreementDialog({ purchase, lines = [], unit, onClose }: Target & { onClose: (refresh: boolean) => void }) {
  const t = useTranslations("admin.commissions");
  const locale = useLocale();
  const { has } = usePermissions();
  const toast = useToast();
  const { state, retry } = useAdminQuery(beneficiaries);
  const [creating, setCreating] = useState(false);
  const [personId, setPersonId] = useState("");
  const [lineId, setLineId] = useState(lines.length === 1 ? lines[0]!.id : "");
  const line = lines.find(item => item.id === lineId);
  const positions = new Map(purchase?.lines.map((row, i) => [row.id, i + 1]));
  const label = (item: PurchaseLineView) => t("lineLabel", {
    model: item.modelName, count: item.remainingQuantity ?? item.quantity, index: positions.get(item.id) ?? item.sortOrder
  });
  const cost = has("Inventory.ViewCosts") ? unit?.cost ?? line?.unitCost : null;
  const [basis, setBasis] = useState<Basis | "">(unit ? "SaleFixedAmount" : "");
  const [value, setValue] = useState("");
  const [notes, setNotes] = useState("");
  const [draft, setDraft] = useState<{ proposal: Proposal; result: Preview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [checkList, setCheckList] = useState(false);
  const lock = useRef(false);
  const terms = basis ? commissionTerms(basis, value) : null;
  const person = state.status === "ready" && state.data.find(item => item.id === personId && item.isActive);
  const valid = !!person && !!(line || unit) && terms && (!costBasis(basis) || cost != null);
  const fixed = basis === "SaleFixedAmount";
  const timing = basis === "PurchaseNetPercent" ? "onReceipt" : fixed ? "onFixedSale" : "future";
  const choose = { value: "", label: t("choose"), disabled: true };
  const money = (amount: number | null) => amount == null ? t("hidden") : formatEgp(amount, locale);
  const duplicate = draft?.result.lines.some(row => row.isExisting && row.beneficiaryId === personId &&
    row.basis === basis && row.ratePercent === terms?.ratePercent && row.fixedAmount === terms?.fixedAmount);
  const close = () => { if (!lock.current) onClose(checkList || uncertain); };
  const changed = unit ? "resaleChanged" : "changed";

  async function targetCurrent() {
    if (unit) {
      const fresh = await fetchStockItem(unit.stockItemId);
      return fresh.units.some(row => row.id === unit.id && row.status === "Available" && row.rowVersion === unit.rowVersion);
    }
    const fresh = await fetchPurchase(purchase.id);
    return fresh.rowVersion === purchase.rowVersion && fresh.lines.some(item => item.id === line?.id);
  }

  async function submit() {
    if (!valid || !terms || !person || lock.current || checkList) return;
    lock.current = true;
    setBusy(true);
    setError("");
    let saving = false;
    try {
      const target = { purchaseLineId: line?.id ?? null, unitId: unit?.id ?? null };
      const proposal = draft?.proposal ?? { ...target, purchaseRowVersion: purchase?.rowVersion ?? null, idempotencyKey: crypto.randomUUID(),
        beneficiaryId: person.id, purchaseId: purchase?.id ?? null, basis, ...terms, notes: notes.trim() || null };
      const payload = { ...target, unitCost: cost ?? 0,
        salePrice: unit?.price ?? line?.price ?? 0, discountAmount: 0, directExpenseAmount: 0, proposed: [{ beneficiaryId: person.id, beneficiaryName: person.name, basis, ...terms }] };
      if (!draft) {
        setDraft({ proposal, result: await preview(payload) });
        return;
      }
      if (!uncertain) {
        const [current, updated] = await Promise.all([targetCurrent(), preview(payload)]);
        if (!current || JSON.stringify(updated) !== JSON.stringify(draft.result)) {
          setCheckList(true);
          setError(t(changed));
          return;
        }
      }
      saving = true;
      await createAgreement(draft.proposal);
      toast(t("saved"));
      onClose(true);
    } catch (reason) {
      const rejected = reason instanceof ApiError && reason.status < 500;
      setCheckList(saving && rejected);
      setUncertain(saving && !rejected);
      setError(t(reason instanceof ApiError && reason.problem.code === "IDEMPOTENCY_KEY_CONFLICT"
        ? "keyConflict" : !saving ? "error" : rejected ? changed : "unknownResult"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog open title={t(unit ? "resaleTitle" : "add")} onClose={close}>
        <div className="flex flex-col gap-4">
          {unit && (
            <div className="flex flex-col gap-1 rounded-xl bg-surface-2 p-3 text-small [overflow-wrap:anywhere]">
              <bdi className="font-semibold">{unit.model}</bdi>
              <bdi dir="ltr" className="font-mono">{commissionUnitLabel(unit.id, unit.code)}</bdi>
              <p className="m-0 text-text-2">{t("resaleScope")}</p>
            </div>
          )}
          {draft ? (
            <>
              <div className="rounded-xl bg-surface-2 p-3 text-small">
                <bdi className="font-semibold">{line && label(line)}</bdi>
                {line && <p className="mb-0 mt-1 text-text-2">{t("conditions", { count: line.remainingQuantity ?? line.quantity })}</p>}
                <p className="mb-0 mt-1">{t(timing)}</p>
              </div>
              <div className="text-small font-semibold">{t("estimated")}</div>
              <ul className="m-0 list-none divide-y divide-border p-0">
                {draft.result.lines.map(row => (
                  <li key={row.agreementId ?? "new"} className="flex flex-wrap items-center justify-between gap-2 py-2 text-small">
                    <div className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                      <span className="font-semibold">{t(row.isExisting ? "existing" : "proposed")} · <bdi>{row.beneficiaryName}</bdi></span>
                      <span>{t(bases.find(key => key === row.basis) ?? "other")} {row.ratePercent != null && <bdi>{row.ratePercent}%</bdi>}</span>
                    </div>
                    <bdi className="font-price">{money(row.estimatedAmount)}</bdi>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap justify-between gap-1 rounded-xl bg-primary-soft p-3 font-semibold text-link">
                <span>{t(unit ? "unitTotal" : "total")}</span><bdi className="font-price">{money(draft.result.totalEstimatedObligation)}</bdi>
              </div>
              {draft.result.lines.some(row => row.basis === "SaleNetPercent" || row.basis === "PurchaseProfitPercent") &&
                <span className="text-small text-text-2">{t("priceHint")}</span>}
              {duplicate && <span role="status" className="text-small font-semibold text-warning">{t("same")}</span>}
            </>
          ) : (
            <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
              {!unit && <SelectField name="line" label={t("line")} value={lineId} onChange={id => { setLineId(id); setBasis(""); setValue(""); }}
                options={[choose, ...lines.map(item => ({ value: item.id, label: label(item) }))]} />}
              <div className="flex items-end gap-1">
                <div className="min-w-0 flex-1">
                  {state.status === "error" ? <div role="alert">{t("error")} <Button onClick={retry}>{t("retry")}</Button></div> :
                    <SelectField name="beneficiary" label={t("pickPerson")} value={personId} onChange={setPersonId}
                      disabled={state.status !== "ready" || !state.data.length}
                      options={state.status === "ready" ? [{ ...choose, label: state.data.length ? t("choose") : t("empty") },
                        ...state.data.map(row => ({ value: row.id, label: row.name + (row.phone ? " · " + row.phone : "") }))] :
                        [{ value: "", label: t("loading") }]} />}
                </div>
                <IconButton icon={UserPlus} label={t("newPerson")} onClick={() => setCreating(true)} />
              </div>
              {!unit && <SelectField name="basis" label={t("basis")} value={basis} disabled={!line}
                onChange={key => { setBasis(key as Basis); setValue(""); }}
                options={[choose, ...bases.filter(key => cost != null || !costBasis(key)).map(key => ({ value: key, label: t(key) }))]} />}
              {basis && <>
                <TextField name="commissionValue" label={t(fixed ? "amount" : "rate")} value={value} onChange={text => setValue(amountInput(text))}
                  inputMode="decimal" ltr error={value && !terms ? t(fixed ? "invalidValue" : "invalidRate") : null} />
                <p className="m-0 text-small text-text-2">{t(timing)}</p>
              </>}
              <TextField name="notes" label={t("notes")} value={notes} onChange={setNotes} maxLength={500} />
            </fieldset>
          )}
          {error && <p className="m-0 text-small text-danger" role="alert">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button disabled={busy} variant="ghost" onClick={() => {
              if (draft && !checkList && !uncertain) { setDraft(null); setError(""); } else close();
            }}>{t(checkList || uncertain ? "close" : draft ? "edit" : "cancel")}</Button>
            {!checkList && <Button variant="primary" loading={busy} disabled={!valid} onClick={() => void submit()}>
              {t(uncertain ? "retry" : draft ? "confirm" : "preview")}
            </Button>}
          </div>
        </div>
      </Dialog>
      {creating && <BeneficiaryDialog onClose={() => setCreating(false)} onSaved={created => {
        setCreating(false); setPersonId(created.id); retry();
      }} />}
    </>
  );
}
