"use client";

import { Banknote, CalendarClock, History, Pencil, Users } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { SelectField } from "@/features/admin/kit/SelectField";
import { TextAreaField } from "@/features/admin/kit/TextAreaField";
import { TextField } from "@/features/admin/kit/TextField";
import { Link } from "@/i18n/navigation";
import { formatDate, formatDateTime, formatEgp } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { cairoToday } from "../dashboard/dashboard-rules";
import { fetchMoneyAccounts, type MoneyAccount } from "../expenses/expenses-api";
import { DataTable, type Column } from "../kit/DataTable";
import { DateField } from "../kit/DateField";
import { Dialog } from "../kit/Dialog";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { FormMessage, PageHeader } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { usePermissions } from "../use-permissions";
import {
  fetchPayrollRoster,
  fetchStaffPayrollPayments,
  payStaffSalary,
  upsertStaffSalary,
  type StaffPayrollPaymentView,
  type StaffPayrollRosterRow
} from "./payroll-api";
import {
  canDisbursePayroll,
  canPaySalary,
  computeNetPay,
  currentMonthKey,
  monthKeyToDateOnly,
  payFormValid,
  salaryFormValid,
  summarizePayroll,
  toPayBody,
  toPayForm,
  toSalaryBody,
  toSalaryForm,
  type PayFormState,
  type SalaryFormState
} from "./payroll-rules";

const ROLE_LABELS_AR: Readonly<Record<string, string>> = {
  Owner: "المالك",
  Admin: "مدير",
  Cashier: "كاشير",
  Tester: "مُختبر النظام",
  Customer: "عميل"
};

function formatRoleCodes(codes: readonly string[], locale: string): string {
  if (locale !== "ar") return codes.join(" · ");
  return codes.map((c) => ROLE_LABELS_AR[c] ?? c).join(" · ");
}

function KpiCard({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border bg-surface p-4">
      <span className="text-xs text-text-3">{label}</span>
      <b className="font-price text-h2 text-text">{value}</b>
      {note ? <span className="text-xs text-text-2">{note}</span> : null}
    </div>
  );
}

/** `/admin/payroll`: staff salaries, auto-recurring monthly expense linkage, and one-click payroll disbursement. */
export function PayrollScreen() {
  const t = useTranslations("admin.payroll");
  const locale = useLocale();
  const { has } = usePermissions();
  const canManage = has("Finance.ManageExpenses");
  const canViewVaults = has("Finance.ViewVaults");
  const canDisburse = canDisbursePayroll(has);
  const [today] = useState(() => cairoToday(new Date()));
  const thisMonth = useMemo(() => currentMonthKey(today), [today]);

  const load = useCallback(async () => {
    const [roster, accounts] = await Promise.all([
      fetchPayrollRoster(),
      canViewVaults ? fetchMoneyAccounts() : Promise.resolve([])
    ]);
    return { roster, accounts };
  }, [canViewVaults]);
  const { state, reload } = useLoad(load);

  const [editing, setEditing] = useState<StaffPayrollRosterRow | null>(null);
  const [paying, setPaying] = useState<StaffPayrollRosterRow | null>(null);
  const [historyOf, setHistoryOf] = useState<StaffPayrollRosterRow | null>(null);

  if (state.status === "loading") {
    return (
      <>
        <PageHeader title={t("title")} />
        <LoadingCard className="h-72" label={t("loading")} />
      </>
    );
  }
  if (state.status === "error") {
    return (
      <>
        <PageHeader title={t("title")} />
        <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={reload} />
      </>
    );
  }

  const { roster, accounts } = state.data;
  const summary = summarizePayroll(roster, thisMonth);
  const expectedDate = monthKeyToDateOnly(thisMonth);

  const columns: Column<StaffPayrollRosterRow>[] = [
    {
      key: "staff",
      header: t("columns.staff"),
      cell: (row) => (
        <div className="flex flex-col gap-0.5">
          {has("System.ManageUsers") ? (
            <Link href={`/admin/users/${row.userAccountId}`} className="font-bold text-text hover:text-link hover:underline">
              {row.fullName}
            </Link>
          ) : (
            <span className="font-bold text-text">{row.fullName}</span>
          )}
          <span className="text-xs text-text-3">{row.salary?.jobTitle || formatRoleCodes(row.roleCodes, locale)}</span>
        </div>
      )
    },
    {
      key: "salary",
      header: t("columns.monthlySalary"),
      align: "end",
      cell: (row) => row.salary && row.salary.baseMonthlySalary > 0 ? (
        <span className="whitespace-nowrap font-price font-bold text-text">
          {formatEgp(row.salary.baseMonthlySalary, locale)}
        </span>
      ) : (
        <span className="text-xs text-text-3">{t("notSet")}</span>
      )
    },
    {
      key: "schedule",
      header: t("columns.schedule"),
      cell: (row) => {
        if (!row.salary || row.salary.baseMonthlySalary <= 0) return <span className="text-xs text-text-3">—</span>;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-text-2">{t("payDay", { day: row.salary.payDayOfMonth })}</span>
            {row.salary.autoPostMonthly ? <Badge tone="brand">{t("autoRecurring")}</Badge> : null}
          </div>
        );
      }
    },
    {
      key: "thisMonth",
      header: t("columns.thisMonth"),
      cell: (row) => {
        if (!row.isActive || !row.salary || !row.salary.isActive || row.salary.baseMonthlySalary <= 0) {
          return <Badge tone="neutral">{t("status.unset")}</Badge>;
        }
        const paid = row.salary.lastPaidMonth === expectedDate;
        return paid
          ? <Badge tone="success">{t("status.paid")}</Badge>
          : <Badge tone="warning">{t("status.due")}</Badge>;
      }
    },
    {
      key: "ytd",
      header: t("columns.ytd"),
      align: "end",
      cell: (row) => (
        <span className="whitespace-nowrap font-price text-text-2">
          {formatEgp(row.salary?.paidThisYear ?? 0, locale)}
        </span>
      )
    },
    {
      key: "actions",
      header: "",
      align: "end",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {canManage ? (
            <>
              <Button size="sm" variant="secondary" iconStart={Pencil} onClick={() => setEditing(row)}>
                {t("actions.configure")}
              </Button>
              {canDisburse && canPaySalary(row) ? (
                <Button size="sm" variant="primary" iconStart={Banknote} onClick={() => setPaying(row)}>
                  {t("actions.pay")}
                </Button>
              ) : null}
            </>
          ) : null}
          <Button size="sm" variant="ghost" iconStart={History} onClick={() => setHistoryOf(row)}>
            {t("actions.history")}
          </Button>
        </div>
      )
    }
  ];

  return (
    <>
      <PageHeader title={t("title")} />
      <p className="m-0 text-small text-text-2">{t("hint")}</p>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label={t("kpi.totalMonthly")} value={formatEgp(summary.totalMonthlyCommitted, locale)} note={t("kpi.monthLabel", { month: thisMonth })} />
        <KpiCard label={t("kpi.activeStaff")} value={String(summary.activeStaffOnPayroll)} note={t("kpi.totalRoster", { count: roster.length })} />
        <KpiCard label={t("kpi.paidThisMonth")} value={String(summary.paidThisMonthCount)} />
        <KpiCard label={t("kpi.remainingThisMonth")} value={String(summary.remainingThisMonthCount)} />
      </div>

      <DataTable
        label={t("title")}
        columns={columns}
        state={{ status: "ready", data: roster }}
        onRetry={reload}
        rowKey={(row) => row.userAccountId}
        empty={t("empty")}
      />

      {editing && canManage ? (
        <EditSalaryDialog
          row={editing}
          accounts={accounts}
          canSeeVaults={canViewVaults}
          canDisburse={canDisburse}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }}
        />
      ) : null}

      {paying && canDisburse ? (
        <PaySalaryDialog
          row={paying}
          monthKey={thisMonth}
          accounts={accounts}
          onClose={() => setPaying(null)}
          onPaid={() => { setPaying(null); reload(); }}
        />
      ) : null}

      {historyOf ? (
        <PaymentHistoryDialog
          row={historyOf}
          onClose={() => setHistoryOf(null)}
        />
      ) : null}
    </>
  );
}

function EditSalaryDialog({
  row,
  accounts,
  canSeeVaults,
  canDisburse,
  onClose,
  onSaved
}: {
  row: StaffPayrollRosterRow;
  accounts: readonly MoneyAccount[];
  canSeeVaults: boolean;
  canDisburse: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("admin.payroll.edit");
  const submit = useSubmit();
  const [form, setForm] = useState<SalaryFormState>(() => toSalaryForm(row.salary));
  const set = (patch: Partial<SalaryFormState>) => setForm((c) => ({ ...c, ...patch }));
  const valid = salaryFormValid(form) && (!form.autoPostMonthly || (
    canDisburse && accounts.some((account) => account.id === form.defaultMoneyAccountId && account.isActive)
  ));

  async function save() {
    if (!valid) return;
    const body = toSalaryBody(form);
    await submit.run(async (headers) => {
      await upsertStaffSalary(row.userAccountId, body, headers);
      onSaved();
    }, t("saved"));
  }

  return (
    <Dialog open onClose={onClose} title={t("title", { name: row.fullName })}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <TextField label={t("jobTitle")} name="jobTitle" value={form.jobTitle} onChange={(jobTitle) => set({ jobTitle })} placeholder={t("jobTitlePlaceholder")} />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={t("baseSalary")} name="baseMonthlySalary" type="number" min="0" step="0.01" ltr required value={form.baseMonthlySalary} onChange={(baseMonthlySalary) => set({ baseMonthlySalary })} />
          <TextField label={t("payDay")} name="payDayOfMonth" type="number" min="1" max="28" step="1" ltr required value={form.payDayOfMonth} onChange={(payDayOfMonth) => set({ payDayOfMonth })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <DateField label={t("hiredAt")} name="hiredAt" value={form.hiredAt} onChange={(hiredAt) => set({ hiredAt })} />
          {canSeeVaults ? (
            <SelectField
              label={t("defaultAccount")}
              name="defaultMoneyAccountId"
              value={form.defaultMoneyAccountId}
              onChange={(defaultMoneyAccountId) => set({ defaultMoneyAccountId })}
              options={[{ value: "", label: t("chooseAccount") }, ...accounts.filter((account) => account.isActive || account.id === form.defaultMoneyAccountId).map((account) => ({
                value: account.id, label: account.name, disabled: !account.isActive
              }))]}
            />
          ) : null}
        </div>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-border bg-surface-2 p-3 text-small">
          <input
            type="checkbox"
            checked={form.autoPostMonthly}
            disabled={!canDisburse && !form.autoPostMonthly}
            onChange={(e) => set({ autoPostMonthly: e.target.checked })}
            className="mt-0.5 size-4 accent-primary"
          />
          <span className="flex flex-col gap-0.5">
            <span className="flex items-center gap-1.5 font-semibold text-text">
              <CalendarClock className="size-4 text-primary" aria-hidden="true" />
              {t("autoPost")}
            </span>
            <span className="text-xs text-text-2">{t(canDisburse ? "autoPostHint" : "autoPostPermission")}</span>
          </span>
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-small">
          <input type="checkbox" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} className="size-4 accent-primary" />
          <Users className="size-4 text-text-3" aria-hidden="true" />
          <span>{t("active")}</span>
        </label>
        <TextAreaField label={t("notes")} name="notes" rows={2} value={form.notes} onChange={(notes) => set({ notes })} />
        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" loading={submit.busy} disabled={!valid}>{t("save")}</Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}

function PaySalaryDialog({
  row,
  monthKey,
  accounts,
  onClose,
  onPaid
}: {
  row: StaffPayrollRosterRow;
  monthKey: string;
  accounts: readonly MoneyAccount[];
  onClose: () => void;
  onPaid: () => void;
}) {
  const t = useTranslations("admin.payroll.pay");
  const locale = useLocale();
  const submit = useSubmit();
  const [form, setForm] = useState<PayFormState>(() => toPayForm(row.salary, monthKey));
  const set = (patch: Partial<PayFormState>) => setForm((c) => ({ ...c, ...patch }));
  const loadPayments = useCallback(() => fetchStaffPayrollPayments(row.userAccountId), [row.userAccountId]);
  const { state: payments, reload: reloadPayments } = useLoad(loadPayments);
  const paid = payments.status === "ready" && payments.data.some((entry) => entry.payrollMonth === monthKeyToDateOnly(form.payrollMonth));
  const hiredAt = row.salary?.hiredAt ?? null;
  const net = computeNetPay(form);
  const valid = payments.status === "ready" && !paid && payFormValid(form, monthKey, hiredAt)
    && accounts.some((account) => account.id === form.moneyAccountId && account.isActive);

  async function disburse() {
    if (!valid) return;
    const body = toPayBody(form);
    await submit.run(async (headers) => {
      await payStaffSalary(row.userAccountId, body, headers);
      onPaid();
    }, t("paid"));
  }

  return (
    <Dialog open onClose={onClose} title={t("title", { name: row.fullName })}>
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void disburse(); }}>
        <p className="m-0 text-xs text-text-2">{t("hint")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label={t("month")} name="payrollMonth" type="month" ltr required min={hiredAt?.slice(0, 7)} max={monthKey}
            value={form.payrollMonth} onChange={(payrollMonth) => set({ payrollMonth })} />
            <SelectField
              label={t("account")}
              name="moneyAccountId"
              value={form.moneyAccountId}
              onChange={(moneyAccountId) => set({ moneyAccountId })}
              options={[{ value: "", label: t("chooseAccount") }, ...accounts.filter((account) => account.isActive).map((account) => ({
                value: account.id, label: account.name
              }))]}
            />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField label={t("base")} name="baseAmount" type="number" ltr readOnly value={form.baseAmount} onChange={() => undefined} />
          <TextField label={t("bonus")} name="bonusAmount" type="number" min="0" step="0.01" ltr value={form.bonusAmount} onChange={(bonusAmount) => set({ bonusAmount })} />
          <TextField label={t("deduction")} name="deductionAmount" type="number" min="0" step="0.01" ltr value={form.deductionAmount} onChange={(deductionAmount) => set({ deductionAmount })} />
        </div>
        <div className="flex items-center justify-between rounded-sm border border-primary/30 bg-primary-soft/40 px-3.5 py-2.5">
          <span className="text-small font-semibold text-text">{t("netTotal")}</span>
          <b className="font-price text-h3 text-primary">{formatEgp(Math.max(0, net), locale)}</b>
        </div>
        <TextField label={t("note")} name="note" value={form.note} onChange={(note) => set({ note })} maxLength={500} hint={t("noteRequired")} />
        {payments.status === "error" ? <Button variant="ghost" onClick={reloadPayments}>{t("retryHistory")}</Button> : null}
        {paid ? <FormMessage message={t("alreadyPaid")} /> : null}
        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" iconStart={Banknote} loading={submit.busy} disabled={!valid}>{t("submit")}</Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}

function PaymentHistoryDialog({ row, onClose }: { row: StaffPayrollRosterRow; onClose: () => void }) {
  const t = useTranslations("admin.payroll.history");
  const locale = useLocale();
  const load = useCallback(() => fetchStaffPayrollPayments(row.userAccountId), [row.userAccountId]);
  const { state, reload } = useLoad(load);

  const columns: Column<StaffPayrollPaymentView>[] = [
    { key: "month", header: t("month"), cell: (p) => <span dir="ltr" className="font-mono text-xs">{p.payrollMonth.slice(0, 7)}</span> },
    { key: "base", header: t("base"), align: "end", cell: (p) => <span className="font-price text-xs">{formatEgp(p.baseAmount, locale)}</span> },
    { key: "bonus", header: t("bonus"), align: "end", cell: (p) => <span className="font-price text-xs text-success">{p.bonusAmount > 0 ? `+${formatEgp(p.bonusAmount, locale)}` : "—"}</span> },
    { key: "deduction", header: t("deduction"), align: "end", cell: (p) => <span className="font-price text-xs text-danger">{p.deductionAmount > 0 ? `-${formatEgp(p.deductionAmount, locale)}` : "—"}</span> },
    { key: "net", header: t("net"), align: "end", cell: (p) => <span className="font-price font-bold">{formatEgp(p.netAmount, locale)}</span> },
    { key: "paidAt", header: t("paidAt"), cell: (p) => <span dir="ltr" className="text-xs text-text-3">{formatDateTime(p.paidAtUtc, locale)}</span> },
    { key: "note", header: t("note"), cell: (p) => <span className="text-xs text-text-2">{p.note || "—"}</span> }
  ];

  return (
    <Dialog open onClose={onClose} title={t("title", { name: row.fullName })} wide>
      <div className="flex flex-col gap-3">
        {row.salary?.hiredAt ? (
          <p className="m-0 text-xs text-text-2">{t("hiredSince", { date: formatDate(`${row.salary.hiredAt}T00:00:00Z`, locale) })}</p>
        ) : null}
        <DataTable label={t("title", { name: row.fullName })} columns={columns} state={state} onRetry={reload} rowKey={(p) => p.id} empty={t("empty")} />
        <div className="flex justify-end">
          <Button variant="ghost" onClick={onClose}>{t("close")}</Button>
        </div>
      </div>
    </Dialog>
  );
}
