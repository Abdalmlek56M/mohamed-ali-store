"use client";

import { Search, Undo2, X } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import { latinNumber } from "@/lib/digits";
import { formatEgp, joinValues } from "@/lib/format";
import { useAdminQuery } from "../kit/use-admin-query";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { fetchAccounts } from "../accounts/accounts-api";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { findSellers } from "../purchases/purchases-api";
import { usePermissions } from "../use-permissions";
import { createSupplierReturn, fetchSupplierReturnUnits, type SupplierReturnUnit } from "./aftersales-api";
import { nonNegativeAmount, RETURN_CATEGORIES, SUPPLIER_RETURN_SETTLEMENTS } from "./aftersales-rules";

interface SupplierReturnDialogProps {
  defaultSellerId?: string;
  defaultPurchaseId?: string;
  onClose: () => void;
  onDone: () => void;
}

/** Records a purchase return back to a supplier: optionally picks a store unit (marks it Returned) and chooses how the refund is settled. */
export function SupplierReturnDialog({ defaultSellerId, defaultPurchaseId, onClose, onDone }: SupplierReturnDialogProps) {
  const t = useTranslations("admin.returns.supplierDialog");
  const tCat = useTranslations("admin.returns.categories");
  const tSettle = useTranslations("admin.returns.settlements");
  const locale = useLocale();
  const submit = useSubmit();
  const { has } = usePermissions();
  const seeCosts = has("Inventory.ViewCosts");
  const seeSerials = has("Inventory.ViewSerials");
  const canSeeAccounts = has("Finance.ViewVaults");

  const [sellerSearch, setSellerSearch] = useState("");
  const term = sellerSearch.trim().replace(/[٠-٩۰-۹]/g, digit => latinNumber(digit));
  const query = useDebouncedValue(term, 250);
  const loadSellers = useCallback((signal: AbortSignal) => findSellers({ q: query || undefined }, signal), [query]);
  const { state: sellersState, retry } = useAdminQuery(defaultSellerId || query !== term ? null : loadSellers);
  const unitRevision = useRef(0);
  const [unitError, setUnitError] = useState(false);

  const [sellerId, setSellerId] = useState(defaultSellerId ?? "");
  const [purchaseId, setPurchaseId] = useState(defaultPurchaseId ?? "");
  const [unitQuery, setUnitQuery] = useState("");
  const [searchingUnits, setSearchingUnits] = useState(false);
  const [unitMatches, setUnitMatches] = useState<SupplierReturnUnit[] | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<SupplierReturnUnit | null>(null);

  const [itemCode, setItemCode] = useState("");
  const [itemName, setItemName] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const [category, setCategory] = useState<string>("Damaged");
  const methods = SUPPLIER_RETURN_SETTLEMENTS.filter(key => has(key === "RefundToAccount" ? "Finance.VerifyPayment" : "Purchasing.PostBill"));
  const [settlement, setSettlement] = useState<string>(methods[0] ?? "");
  const { state: accountsState } = useAdminQuery(canSeeAccounts && settlement === "RefundToAccount" ? fetchAccounts : null);
  const units = useTranslations("admin.inventory.units");
  const [amount, setAmount] = useState("");
  const [refundAccountId, setRefundAccountId] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");

  const parsedAmount = nonNegativeAmount(amount);
  const amountOk = parsedAmount !== null && parsedAmount > 0;
  const valid = methods.some(key => key === settlement) && !searchingUnits && Boolean(sellerId) && Boolean(selectedUnit || itemName.trim()) && amountOk && reason.trim() !== "";

  async function searchUnits(override?: string) {
    const revision = ++unitRevision.current;
    setUnitError(false);
    setUnitMatches(null);
    setSearchingUnits(true);
    try {
      const q = (override ?? unitQuery).trim() || undefined;
      const list = await fetchSupplierReturnUnits(sellerId, defaultPurchaseId || undefined, q);
      if (revision !== unitRevision.current) return;
      setUnitMatches(list);
      if (list.length === 1 && list[0]) {
        pickUnit(list[0]);
      }
    } catch {
      if (revision === unitRevision.current) setUnitError(true);
    } finally {
      if (revision === unitRevision.current) setSearchingUnits(false);
    }
  }

  function resetUnit() {
    unitRevision.current++;
    setUnitError(false);
    setSearchingUnits(false);
    setUnitMatches(null);
    setPurchaseId(defaultPurchaseId ?? "");
    if (selectedUnit) {
      setSelectedUnit(null);
      setItemCode("");
      setItemName("");
      setSerialNumber("");
      setAmount("");
    }
  }

  function changeSeller(id: string) {
    resetUnit();
    setUnitQuery("");
    setRefundAccountId("");
    setSellerId(id);
  }

  function pickUnit(unit: SupplierReturnUnit) {
    setSelectedUnit(unit);
    setItemCode(unit.stockItemCode);
    setItemName(unit.name);
    setSerialNumber(seeSerials ? unit.serialNumber ?? "" : "");
    setAmount(seeCosts && unit.acquisitionCost != null ? String(unit.acquisitionCost) : "");
    setPurchaseId(defaultPurchaseId ?? unit.purchaseId ?? "");
    setUnitMatches(null);
  }

  const activeAccounts = accountsState.status === "ready" ? accountsState.data.filter((acc) => acc.isActive) : [];

  return (
    <Dialog open onClose={onClose} title={t("title")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (parsedAmount === null || !valid) return;
          void submit.run(async () => {
            await createSupplierReturn({
              sellerId,
              purchaseId: purchaseId || null,
              unitId: selectedUnit?.unitId ?? null,
              itemCode: itemCode.trim() || null,
              itemName: itemName.trim() || null,
              serialNumber: serialNumber.trim() || null,
              category,
              settlement,
              refundAmount: parsedAmount,
              refundAccountId: settlement === "RefundToAccount" && refundAccountId ? refundAccountId : null,
              reason: reason.trim(),
              notes: notes.trim() || null
            });
            onDone();
            onClose();
          }, t("done"));
        }}
      >
        {!defaultSellerId ? (
          <div className="flex flex-col gap-2">
            <TextField label={t("sellerSearch")} name="sellerSearch" type="search" value={sellerSearch}
              disabled={submit.busy} onChange={event => {
                if (sellerId || selectedUnit || searchingUnits || unitMatches) changeSeller("");
                setSellerSearch(event.target.value);
              }} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
            {sellersState.status === "loading" ? <span role="status" className="text-small">{t("loading")}</span>
              : sellersState.status === "error" ? (
                <div role="alert" className="flex flex-wrap items-center gap-2 text-small">
                  {t("sellerError")}<Button variant="outline" type="button" onClick={retry}>{t("retry")}</Button>
                </div>
              ) : sellersState.data.length ? (
                <>
                  <Select label={t("supplier")} value={sellerId} disabled={submit.busy} onChange={event => changeSeller(event.target.value)}>
                    <option value="">{t("chooseSupplier")}</option>
                    {sellersState.data.map(seller => (
                      <option key={seller.id} value={seller.id}>{seller.name} · {seller.phone}</option>
                    ))}
                  </Select>
                  {sellersState.data.length >= 50 && <p className="m-0 text-caption text-text-2">{t("refine")}</p>}
                </>
              ) : <span className="text-small" role="status">{t("noSellers")}</span>}
          </div>
        ) : null}

        {/* Unit search */}
        <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-3">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField
                label={t("unitSearch")}
                value={unitQuery}
                onChange={(event) => { resetUnit(); setUnitQuery(event.target.value); }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void searchUnits();
                  }
                }}
              />
            </div>
            <BarcodeScanButton
              onScan={(code) => {
                resetUnit();
                setUnitQuery(code);
                void searchUnits(code);
              }}
              className="mb-0.5 shrink-0"
            />
            <Button type="button" variant="secondary" iconStart={Search} loading={searchingUnits} onClick={() => void searchUnits()}>
              {t("searchAction")}
            </Button>
          </div>
          {unitError && <p role="alert" className="text-small text-danger">{t("unitError")}</p>}
          {unitMatches !== null ? (
            unitMatches.length === 0 ? (
              <p className="text-caption text-text-3">{t("unitsEmpty")}</p>
            ) : (
              <ul className="flex max-h-40 flex-col gap-1.5 overflow-y-auto">
                {unitMatches.map((unit) => (
                  <li key={unit.unitId}>
                    <button
                      type="button"
                      onClick={() => pickUnit(unit)}
                      className="flex w-full flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-surface px-2.5 py-2 text-start transition-colors hover:bg-surface-3"
                    >
                      <span className="flex flex-col gap-0.5">
                        <span className="text-small font-semibold text-text">{unit.name}</span>
                        <span className="flex flex-wrap gap-2 text-caption text-text-3">
                          <span dir="ltr" className="font-price">{unit.stockItemCode}</span>
                          {seeSerials && unit.serialNumber ? <span className="font-price">{units("columns.serial")} <bdi>{unit.serialNumber}</bdi></span> : null}
                          {(unit.status === "Available" || unit.status === "Scrapped") && <span>{units(`status.${unit.status}`)}</span>}
                        </span>
                      </span>
                      {seeCosts && unit.acquisitionCost != null && <span className="font-price text-small font-bold text-text">{formatEgp(unit.acquisitionCost, locale)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : null}
          {selectedUnit ? (
            <div className="flex items-center justify-between gap-2 rounded-sm border border-primary/40 bg-surface px-2.5 py-1.5 text-caption">
              <span className="text-text">{selectedUnit.name} ({selectedUnit.stockItemCode})</span>
              <Button type="button" size="sm" variant="ghost" iconStart={X} onClick={() => { resetUnit(); setUnitQuery(""); }}>
                {t("clearUnit")}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={t("itemName")} value={itemName} maxLength={255} onChange={(event) => setItemName(event.target.value)} disabled={Boolean(selectedUnit)} />
          <TextField label={t("itemCode")} dir="ltr" value={itemCode} maxLength={64} onChange={(event) => setItemCode(event.target.value)} disabled={Boolean(selectedUnit)} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={t("category")} value={category} onChange={(event) => setCategory(event.target.value)}>
            {RETURN_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{tCat(cat)}</option>
            ))}
          </Select>
          <Select label={t("settlement")} value={settlement} onChange={(event) => { setSettlement(event.target.value); setRefundAccountId(""); }}>
            {methods.map((mode) => (
              <option key={mode} value={mode}>{tSettle(mode)}</option>
            ))}
          </Select>
        </div>

        <TextField
          label={t("amount")}
          inputMode="decimal"
          dir="ltr"
          value={amount}
          onChange={(event) => setAmount(latinNumber(event.target.value))}
          error={amount.trim() !== "" && !amountOk ? t("amountInvalid") : submit.errors.fields.refundAmount}
        />

        {settlement === "RefundToAccount" && canSeeAccounts && activeAccounts.length > 0 ? (
          <Select label={t("refundAccount")} value={refundAccountId} onChange={(event) => setRefundAccountId(event.target.value)}>
            <option value="">{t("defaultAccount")}</option>
            {activeAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>{joinValues([acc.name, formatEgp(acc.balance, locale)], locale)}</option>
            ))}
          </Select>
        ) : null}

        <TextField label={t("reason")} value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} error={submit.errors.fields.reason} />
        <TextField label={t("notes")} value={notes} maxLength={500} onChange={(event) => setNotes(event.target.value)} />

        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" iconStart={Undo2} loading={submit.busy} disabled={!valid}>{t("confirm")}</Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}
