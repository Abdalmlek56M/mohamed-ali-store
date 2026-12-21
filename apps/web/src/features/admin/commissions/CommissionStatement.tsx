"use client";

import { ArrowLeft, ArrowDownLeft, Banknote, BanknoteArrowDown, BookOpenText, ChevronDown, FileSignature, ListFilter, ListOrdered, Pencil, Phone, RefreshCw, Undo2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/ds/IconButton";
import { formatDate, formatEgp } from "@/lib/format";
import { Button } from "../kit/Button";
import { Pager } from "../kit/Pager";
import { Dialog } from "../kit/Dialog";
import { CommissionBalance } from "./CommissionBalance";
import { SelectField } from "../kit/SelectField";
import { DateField } from "../kit/DateField";
import { useAdminQuery } from "../kit/use-admin-query";
import { usePermissions } from "../use-permissions";
import { SELLER_PAYMENT_METHODS } from "../purchases/purchase-rules";
import { AgreementList } from "./AgreementList";
import { PayoutDialog } from "./PayoutDialog";
import { RecoveryDialog, type RecoveryAttempt } from "./RecoveryDialog";
import { agreements, statement, type Beneficiary, type Filters, type LedgerEntry, type Statement } from "./commissions-api";
import { bases, canManageCommissions, canPayCommission, canRecoverCommission, commissionUnitLabel, hasRecoverableCommission, referenceLabel, statuses } from "./commission-rules";

const tabs = ["entries", "agreements", "payments"] as const;
const tabIcons = { entries: ListOrdered, agreements: FileSignature, payments: Banknote };
const noFilters: Filters = {};

export function CommissionStatement({ person, onEdit, onBack }: { person: Beneficiary; onEdit: () => void; onBack: () => void }) {
  const t = useTranslations("admin.commissions");
  const methods = useTranslations("admin.purchases.sellerPayment");
  const locale = useLocale();
  const { has } = usePermissions();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (window.matchMedia("(max-width: 1023px)").matches) {
      title.current?.focus({ preventScroll: true });
      title.current?.closest("section")?.scrollIntoView({ block: "start" });
    }
  }, []);
  const [tab, setTab] = useState<typeof tabs[number]>("entries");
  const [paying, setPaying] = useState(false);
  const [recovering, setRecovering] = useState<LedgerEntry | null>(null);
  const [recoveryAttempts, setRecoveryAttempts] = useState<Record<string, RecoveryAttempt | undefined>>({});
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [editing, setEditing] = useState<Filters | null>(null);
  const [entriesPage, setEntriesPage] = useState(1);
  const [payoutsPage, setPayoutsPage] = useState(1);
  const [agreementPage, setAgreementPage] = useState(1);
  const [unitPage, setUnitPage] = useState(1);
  const filtered = Object.values(filters).some(Boolean);
  const load = useCallback((signal: AbortSignal) => statement(person.id, {
    ...filters, entriesPage, entriesPageSize: 20, payoutsPage, payoutsPageSize: 20
  }, signal), [person.id, filters, entriesPage, payoutsPage]);
  const { state, retry } = useAdminQuery(load);
  const data = state.status === "ready" && state.data.beneficiary.id === person.id ? state.data : null;
  const loadAgreements = useCallback((signal: AbortSignal) =>
    agreements({ beneficiaryId: person.id, page: agreementPage, pageSize: 20 }, signal), [person.id, agreementPage]);
  const list = useAdminQuery(tab === "agreements" || !!editing ? loadAgreements : null);
  const loadUnits = useCallback((signal: AbortSignal) => statement(person.id, {
    entriesPage: unitPage, entriesPageSize: 20, payoutsPageSize: 1
  }, signal), [person.id, unitPage]);
  const separateUnits = filtered || unitPage !== entriesPage;
  const choices = useAdminQuery(editing && separateUnits ? loadUnits : null);
  const units = separateUnits ? choices.state.status === "ready" ? choices.state.data : null : data;
  const canPay = data && canPayCommission(has("Finance.Disburse"), filtered, data.totalsComplete, data.payableBalance);
  const canRecover = canRecoverCommission(has);
  const invalidDates = editing?.from && editing.to && editing.from > editing.to;
  const reload = () => { retry(); list.retry(); choices.retry(); };
  const change = (next: Filters) => {
    setFilters(next);
    setEntriesPage(1);
    setPayoutsPage(1);
    setEditing(null);
  };
  const busyOrError = (error: boolean) => error
    ? <div role="alert">{t("error")} <Button onClick={reload}>{t("retry")}</Button></div>
    : <span role="status">{t("loading")}</span>;

  return (
    <section className="flex min-w-0 scroll-mt-20 flex-col gap-4 rounded-2xl bg-surface p-4 shadow-xs ring-1 ring-border/60 [overflow-wrap:anywhere] sm:gap-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2 text-small font-semibold text-text-2">
          <IconButton className="lg:hidden" label={t("back")} icon={ArrowLeft} flipInRtl onClick={onBack} />
          <BookOpenText className="hidden text-link lg:block" size={18} aria-hidden />
          {t("statement")}
        </div>
        <div className="flex items-center gap-1">
          <IconButton icon={ListFilter} label={t("filters")} aria-pressed={filtered} onClick={() => { setUnitPage(filtered ? 1 : entriesPage); setEditing(filters); }} />
          <IconButton label={t("reopen")} icon={RefreshCw} onClick={reload} />
          {canManageCommissions(has) && <IconButton label={t("editPerson")} icon={Pencil} onClick={onEdit} />}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <h2 ref={title} tabIndex={-1} className="m-0 scroll-mt-24 font-display text-h2 font-bold text-text"><bdi>{person.name}</bdi></h2>
        <div className="flex flex-wrap items-center gap-2.5 text-small text-text-2">
          <span className="rounded-full bg-surface-2 px-2.5 py-1 text-caption font-medium">{t(person.kind === "Employee" ? "Employee" : "Broker")}</span>
          {!person.isActive && <span className="text-warning">{t("inactive")}</span>}
          {person.phone && <span className="inline-flex items-center gap-1.5"><Phone size={14} aria-hidden /><bdi dir="ltr">{person.phone}</bdi></span>}
        </div>
      </div>
      {data ? <CommissionBalance data={data} filtered={filtered} onPay={canPay ? () => setPaying(true) : undefined} />
        : busyOrError(state.status === "error")}
      {filtered && <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl bg-surface-2 px-3 py-2 text-small text-text-2">
        <span>{t("filtered")}</span>
        <Button variant="ghost" size="sm" onClick={() => change(noFilters)}>{t("clear")}</Button>
      </div>}
      <div role="group" aria-label={t("statement")} className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1">
        {tabs.map(key => {
          const Icon = tabIcons[key];
          return <button key={key} type="button" aria-pressed={key === tab}
            className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-small font-medium text-text-2 transition-colors hover:text-text aria-pressed:bg-surface aria-pressed:font-semibold aria-pressed:text-link aria-pressed:shadow-xs sm:flex-row sm:gap-2"
            onClick={() => setTab(key)}><Icon size={17} aria-hidden />{t(key)}</button>;
        })}
      </div>
      {tab === "agreements" ? list.state.status === "ready" ?
        <AgreementList page={list.state.data} onPage={setAgreementPage} onChange={reload} /> : busyOrError(list.state.status === "error") :
        data && (
          <>
            {tab === "payments" && filtered && <span className="text-caption text-text-2">{t("dateOnly")}</span>}
            {tab === "payments" && data.payoutsTotalAmount != null &&
              <p className="m-0 text-small">{t("paymentsTotal")} · <bdi>{formatEgp(data.payoutsTotalAmount, locale)}</bdi></p>}
            <ul className="m-0 list-none divide-y divide-border p-0">
              {tab === "payments" ? data.payouts.map(row => {
                const method = SELLER_PAYMENT_METHODS.find(value => value === row.method);
                return (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-small">
                    <div className="flex min-w-0 flex-col gap-1">
                      <span>{method ? methods(`methods.${method}`) : t("other")}</span>
                      <span className="text-caption text-text-2">{formatDate(row.occurredOn, locale)}</span>
                      {row.reference && <bdi>{row.reference}</bdi>}
                    </div>
                    <bdi className="font-price font-semibold">{formatEgp(row.amount, locale)}</bdi>
                  </li>
                );
              }) : data.entries.map(row => (
                <li key={row.id} className="py-1 text-small">
                  <details className="group">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 py-2">
                      {row.entryType === "Reversal" ?
                        <Undo2 className="shrink-0 rounded-full bg-warning-soft p-1.5 text-warning" size={29} aria-hidden /> :
                        <ArrowDownLeft className="shrink-0 rounded-full bg-success-soft p-1.5 text-success" size={29} aria-hidden />}
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="font-semibold">{t(row.entryType === "Reversal" ? "Reversal" : "Accrual")} · {t(bases.find(key => key === row.basis) ?? "other")}</span>
                        <span className="text-caption text-text-2">{formatDate(row.createdAtUtc, locale)} · {t(statuses.find(key => key === row.status) ?? "other")}</span>
                      </span>
                      <bdi dir="ltr" className="max-w-[36%] font-price font-semibold tabular-nums">{formatEgp(row.amount, locale)}</bdi>
                      <ChevronDown className="shrink-0 text-text-2 group-open:rotate-180" size={15} aria-hidden />
                    </summary>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-surface-2 p-3 text-caption text-text-2">
                      <span>{t("agreement")} <bdi>{row.agreementReference || referenceLabel(row.agreementId)}</bdi></span>
                      {row.unitId && <span>{t("unit")} <bdi dir="ltr">{commissionUnitLabel(row.unitId, row.itemCode)}</bdi></span>}
                      <bdi>{[row.purchaseCode, row.itemName].filter(Boolean).join(" · ")}</bdi>
                      {row.reversedPaidAmount > 0 && <span>{t("paidReversal")} <bdi>{formatEgp(row.reversedPaidAmount, locale)}</bdi></span>}
                      {row.reversedUnpaidAmount > 0 && <span>{t("unpaidReversal")} <bdi>{formatEgp(row.reversedUnpaidAmount, locale)}</bdi></span>}
                      {row.paidAmount > 0 && <span>{t("paid")} <bdi>{formatEgp(row.paidAmount, locale)}</bdi></span>}
                      {row.entryType === "Reversal" && row.reversedPaidAmount > 0 && row.recoveredAmount != null && row.recoverableAmount != null &&
                        <dl className="m-0 flex w-full flex-wrap gap-x-4 gap-y-2 border-t border-border pt-2">
                          {([["recovered", row.recoveredAmount], ["recoverable", row.recoverableAmount]] as const).map(([label, value]) => (
                            <div key={label} className="flex flex-wrap items-baseline gap-1.5">
                              <dt>{t(label)}</dt>
                              <dd className="m-0 font-price font-semibold text-text"><bdi>{formatEgp(value, locale)}</bdi></dd>
                            </div>
                          ))}
                        </dl>}
                      {canRecover && (hasRecoverableCommission(row) || recoveryAttempts[row.id]) &&
                        <Button variant="secondary" size="sm" className="max-sm:w-full" icon={BanknoteArrowDown}
                          onClick={() => setRecovering(row)}>{t(recoveryAttempts[row.id] ? "retryRecovery" : "recover")}</Button>}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            {!(tab === "payments" ? data.payouts : data.entries).length && <p className="m-0 py-2 text-small text-text-2">{t("noEntries")}</p>}
            {tab === "payments" ? data.payoutsTotalCount > data.payoutsPageSize &&
              <Pager info={{ page: payoutsPage, pageSize: data.payoutsPageSize, total: data.payoutsTotalCount }} onPage={setPayoutsPage} /> :
              data.entriesTotalCount > data.entriesPageSize &&
              <Pager info={{ page: entriesPage, pageSize: data.entriesPageSize, total: data.entriesTotalCount }} onPage={setEntriesPage} />}
          </>
        )}
      {paying && canPay && data && <PayoutDialog data={data} onClose={refresh => { setPaying(false); if (refresh) reload(); }} />}
      {recovering && canRecover && <RecoveryDialog person={person} row={recovering} pending={recoveryAttempts[recovering.id]}
        onPending={attempt => setRecoveryAttempts(previous => ({ ...previous, [recovering.id]: attempt }))}
        onClose={refresh => { setRecovering(null); if (refresh) reload(); }} />}
      {editing && (
        <Dialog open title={t("filters")} onClose={() => setEditing(null)}>
          <div className="flex flex-col gap-3">
            {(["from", "to"] as const).map(key => (
              <DateField key={key} name={key} label={t(key)} value={editing[key] ?? ""}
                onChange={value => setEditing({ ...editing, [key]: value || undefined })} />
            ))}
            {invalidDates && <span role="alert" className="text-small text-danger">{t("badDates")}</span>}
            <SelectField name="status" label={t("status")} value={editing.status ?? ""}
              onChange={value => setEditing({ ...editing, status: value || undefined })}
              options={[{ value: "", label: t("all") }, ...statuses.map(value => ({ value, label: t(value) }))]} />
            {list.state.status === "ready" ? <>
              <SelectField name="agreement" label={t("agreement")} value={editing.agreementId ?? ""}
                onChange={value => setEditing({ ...editing, agreementId: value || undefined })}
                options={withSelection(editing.agreementId, t("all"), list.state.data.items.map(item => ({
                  value: item.id, label: t(bases.find(key => key === item.basis) ?? "other") + " · " + (item.agreementReference || referenceLabel(item.id))
                })))} />
              {list.state.data.total > list.state.data.pageSize && <Pager info={list.state.data} onPage={setAgreementPage} />}
            </> : busyOrError(list.state.status === "error")}
            {units ? <>
              <SelectField name="unit" label={t("unit")} value={editing.unitId ?? ""}
                onChange={value => setEditing({ ...editing, unitId: value || undefined })}
                options={withSelection(editing.unitId, t("all"), unitOptions(units))} />
              {units.entriesTotalCount > units.entriesPageSize &&
                <Pager info={{ page: unitPage, pageSize: units.entriesPageSize, total: units.entriesTotalCount }} onPage={setUnitPage} />}
            </> : busyOrError(separateUnits ? choices.state.status === "error" : state.status === "error")}
            <Button variant="primary" disabled={!!invalidDates} onClick={() => { change(editing); setTab("entries"); }}>{t("apply")}</Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function unitOptions(data: Statement) {
  const values = new Map<string, string>();
  for (const row of data.entries) {
    if (row.unitId) values.set(row.unitId, [commissionUnitLabel(row.unitId, row.itemCode), row.itemName].filter(Boolean).join(" · "));
  }
  return Array.from(values, ([value, label]) => ({ value, label }));
}

function withSelection(id: string | undefined, all: string, options: { value: string; label: string }[]) {
  if (id && !options.some(item => item.value === id)) options.unshift({ value: id, label: referenceLabel(id) });
  return [{ value: "", label: all }, ...options];
}
