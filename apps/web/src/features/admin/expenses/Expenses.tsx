"use client";

import { Receipt, Repeat, ShoppingBag, Percent } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { StatCard } from "@/components/ds/StatCard";
import { formatDate, formatEgp } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { PageHeader } from "../kit/PageHeader";
import { DataTable, type Column } from "../kit/DataTable";
import { DonutChart } from "../kit/DonutChart";
import { donutSlices } from "../kit/donut-rules";
import { useUrlFilters } from "../kit/use-url-filters";
import { usePermissions } from "../use-permissions";
import { PARTNERS_ENABLED } from "../partner-feature";
import { cairoToday } from "../dashboard/dashboard-rules";
import { ExpenseForm } from "./ExpenseForm";
import { ExpensePeriodSwitch } from "./ExpensePeriodSwitch";
import { ExpenseReceiptDialog } from "./ExpenseReceiptDialog";
import { ExpenseTypesPanel } from "./ExpenseTypesPanel";
import { RecurringExpensesPanel } from "./RecurringExpensesPanel";
import {
  fetchExpenseSummary,
  fetchExpenseTypes,
  fetchExpenses,
  fetchMoneyAccounts,
  fetchPartners,
  fetchRecurringExpenses,
  type Expense
} from "./expenses-api";
import { expenseLink, expensePeriodRange, parseExpensePeriod } from "./expense-rules";
import { EyeIcon } from "@/components/ds/icons";
import { Button } from "../kit/Button";

const FILTERS = { period: "month", from: "", to: "" };

function Body({ from, to, canViewVaults, canManage }: { from: string; to: string; canViewVaults: boolean; canManage: boolean }) {
  const t = useTranslations("admin.expenses");
  const locale = useLocale();
  const [today] = useState(() => cairoToday(new Date()));
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [expenses, summary, types, recurring, accounts, partners] = await Promise.all([
      fetchExpenses(from, to),
      fetchExpenseSummary(from, to),
      fetchExpenseTypes(),
      fetchRecurringExpenses(),
      canViewVaults ? fetchMoneyAccounts() : Promise.resolve([]),
      PARTNERS_ENABLED ? fetchPartners().catch(() => []) : Promise.resolve([])
    ]);
    return { expenses, summary, types, recurring, accounts, partners };
  }, [from, to, canViewVaults]);
  const { state, reload } = useLoad(load);
  if (state.status === "loading") return <LoadingCard className="h-72" />;
  if (state.status === "error") {
    return (
      <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={reload} />
    );
  }

  const { expenses, summary, types, recurring, accounts, partners } = state.data;
  const accountsById = new Map(accounts.map((account) => [account.id, account.name]));
  const partnersById = new Map(partners.map((partner) => [partner.id, partner.name]));
  const change = summary.changePercent;
  const slices = donutSlices(summary.byType.map((row) => ({ key: row.type, label: row.type, value: row.amount })), t("splits.other"));
  const linkLabels = { order: t("links.order"), unit: t("links.unit"), build: t("links.build") };

  function paidFrom(expense: Expense): string {
    if (expense.paidByPartnerId) return partnersById.get(expense.paidByPartnerId) ?? t("none");
    if (expense.recurringExpenseId) return t("automatic");
    if (!canViewVaults) return t("none");
    return expense.moneyAccountId ? accountsById.get(expense.moneyAccountId) ?? t("defaultAccount") : t("defaultAccount");
  }

  const columns: Column<Expense>[] = [
    { key: "date", header: t("columns.date"), cell: (expense) => <span className="whitespace-nowrap font-price text-caption text-text-2">{formatDate(`${expense.expenseDate}T00:00:00Z`, locale)}</span> },
    { key: "category", header: t("columns.type"), cell: (expense) => <span className="font-semibold text-text">{expense.category}</span> },
    { key: "note", header: t("columns.note"), cell: (expense) => <span dir="auto" className="block max-w-56 truncate text-small text-text-2 [unicode-bidi:isolate]">{expense.note ?? t("none")}</span> },
    {
      key: "link", header: t("columns.link"),
      cell: (expense) => {
        const link = expenseLink(expense);
        return <span className="text-caption text-text-3">{link ? linkLabels[link] : t("none")}</span>;
      }
    },
    { key: "amount", header: t("columns.amount"), align: "end", cell: (expense) => <span className="whitespace-nowrap font-price font-bold tabular-nums text-text">{formatEgp(expense.amount, locale)}</span> },
    { key: "paidFrom", header: t("columns.paidFrom"), cell: (expense) => <span className="text-caption text-text-2">{paidFrom(expense)}</span> },
    {
      key: "receipt", header: t("columns.receipt"),
      cell: (expense) => expense.hasReceipt ? <Button size="sm" variant="ghost" icon={EyeIcon} onClick={() => setReceiptId(expense.id)}>{t("receipt.open")}</Button> : <span className="text-caption text-text-3">{t("none")}</span>
    }
  ];

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("kpi.total")} icon={Receipt} value={formatEgp(summary.total, locale)} hint={change === null ? t("kpi.noComparison") : t("kpi.change", { percent: Math.abs(change) })} />
        <StatCard label={t("kpi.fixed")} icon={Repeat} value={formatEgp(summary.fixedMonthly, locale)} hint={t("kpi.fixedNote")} />
        <StatCard label={t("kpi.percentOfSales")} icon={Percent} value={summary.percentOfSales === null ? t("none") : `${summary.percentOfSales}%`} />
        <StatCard label={t("kpi.sales")} icon={ShoppingBag} value={formatEgp(summary.grossSales, locale)} />
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_380px] 2xl:items-start">
        <DataTable label={t("title")} columns={columns} state={{ status: "ready", data: expenses }} onRetry={reload} rowKey={(expense) => expense.id} empty={t("empty")} />
        <section className="flex min-w-0 flex-col gap-3.5 rounded-2xl bg-surface p-5 shadow-xs ring-1 ring-border/60">
          <h2 className="m-0 font-display text-h3 font-semibold text-text">{t("splits.title")}</h2>
          {slices.length === 0 ? <p className="m-0 text-small text-text-3">{t("splits.empty")}</p> : (
            <div className="flex flex-col items-center gap-4">
              <DonutChart slices={slices} centerTop={t("splits.total")} centerBottom={formatEgp(summary.total, locale)} />
              <ul className="m-0 flex w-full min-w-0 list-none flex-col gap-2 p-0 text-small">
                {slices.map((slice) => (
                  <li key={slice.key} className="flex items-center gap-2">
                    <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} />
                    <span dir="auto" className="min-w-0 flex-1 truncate [unicode-bidi:isolate]">{slice.label}</span>
                    <span dir="ltr" className="whitespace-nowrap font-price text-caption text-text-3">{slice.percent}%</span>
                    <span className="whitespace-nowrap font-price font-bold tabular-nums text-text">{formatEgp(slice.value, locale)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {canManage ? <ExpenseForm types={types} accounts={accounts} partners={partners} canSeeVaults={canViewVaults} today={today} onCreated={() => reload()} onTypesChanged={reload} /> : null}
      <ExpenseTypesPanel types={types} canManage={canManage} onChanged={reload} />
      <RecurringExpensesPanel templates={recurring} types={types} accounts={accounts} canSeeVaults={canViewVaults} canManage={canManage} onChanged={reload} />
      {receiptId ? <ExpenseReceiptDialog id={receiptId} onClose={() => setReceiptId(null)} /> : null}
    </>
  );
}

/** ADM-Expenses: the period in the URL, totals, the list, the split, the form and the type/recurring settings. */
export function Expenses() {
  const t = useTranslations("admin.expenses");
  const { has } = usePermissions();
  const canViewVaults = has("Finance.ViewVaults");
  const canManage = has("Finance.ManageExpenses");
  const { values, set } = useUrlFilters(FILTERS);
  const period = parseExpensePeriod(values.period);
  const [today] = useState(() => cairoToday(new Date()));
  const range = expensePeriodRange(period, today, values);
  return (
    <>
      <PageHeader title={t("title")} />
      <ExpensePeriodSwitch period={period} from={values.from} to={values.to} onChange={set} />
      {range ? <Body from={range.from} to={range.to} canViewVaults={canViewVaults} canManage={canManage} /> : <p className="m-0 text-small text-text-3">{t("pickRange")}</p>}
    </>
  );
}
