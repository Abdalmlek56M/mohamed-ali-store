"use client";

import { Boxes, Receipt, ScanBarcode } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { formatDate } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { CASHIER_HOME } from "../admin-nav";
import { PARTNERS_ENABLED } from "../partner-feature";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { PageHeader } from "../kit/PageHeader";
import { useUrlFilters } from "../kit/use-url-filters";
import { ExportSection } from "../system/ExportSection";
import { canExportBusinessReport } from "../system/system-rules";
import { usePermissions } from "../use-permissions";
import { CategoriesPanel, ConditionPanel, LeadSourcesPanel, TodoPanel, UsagesPanel } from "./BreakdownPanels";
import { fetchDashboard, type AdminDashboard } from "./dashboard-api";
import { cairoToday, parsePeriod, periodRange, type DateRange, type Period } from "./dashboard-rules";
import { KpiCards } from "./KpiCards";
import { PeriodSwitch } from "./PeriodSwitch";
import { SalesChart } from "./SalesChart";
import { AccountsPanel, AgingPanel, DemandPanel, PartnersPanel } from "./StockPanels";

const FILTERS = { period: "month", from: "", to: "" };

function Skeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, index) => (
          <LoadingCard key={index} className="h-[112px]" />
        ))}
      </div>
      <LoadingCard className="h-80" />
    </div>
  );
}

function Content({ from, to }: DateRange) {
  const { has } = usePermissions();
  const showRequests = has("Requests.View");
  const t = useTranslations("admin.dashboard");
  const locale = useLocale();
  const load = useCallback(() => fetchDashboard({ from, to }), [from, to]);
  const { state, reload } = useLoad<AdminDashboard>(load, "orders");

  if (state.status === "loading") {
    return (
      <div role="status" aria-label={t("loading")}>
        <Skeleton />
      </div>
    );
  }
  if (state.status === "error") {
    return <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={reload} />;
  }

  const { dashboard: data, newRequests, notifyMeDemand } = state.data;
  return (
    <>
      <p className="text-small text-text-2">
        {t("comparedWith", { from: formatDate(data.previousFrom, locale), to: formatDate(data.previousTo, locale) })}
      </p>
      <KpiCards data={data} />
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <SalesChart days={data.days} />
        <div className="max-lg:-order-1">
          <TodoPanel todo={data.todo} newRequests={newRequests} />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <LeadSourcesPanel rows={data.leadSources} />
        <CategoriesPanel rows={data.topCategories} />
        <ConditionPanel data={data} />
      </div>
      <div className={showRequests ? "grid gap-4 lg:grid-cols-2" : "grid gap-4"}>
        <UsagesPanel rows={data.usages} />
        {showRequests && <DemandPanel rows={notifyMeDemand} />}
      </div>
      <AgingPanel aging={data.stockAging} />
      {((PARTNERS_ENABLED && data.partnerProfitsThisMonth !== null) || data.snapshot.cashAvailable !== null) ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {PARTNERS_ENABLED && data.partnerProfitsThisMonth !== null ? <PartnersPanel rows={data.partnerProfitsThisMonth} /> : null}
          {data.snapshot.cashAvailable !== null ? <AccountsPanel rows={data.snapshot.accounts} /> : null}
        </div>
      ) : null}
    </>
  );
}

/** ADM-Dashboard: the owner's overview for a period (kept in the URL), against the previous period of the same length. */
export function Dashboard() {
  const t = useTranslations("admin.dashboard");
  const { has } = usePermissions();
  const tExport = useTranslations("admin.system.export");
  const showReport = canExportBusinessReport(has);
  const { values, set } = useUrlFilters(FILTERS);
  const period: Period = parsePeriod(values.period);
  const [today] = useState(() => cairoToday(new Date()));
  const range = periodRange(period, today, values);

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <>
            {showReport ? (
              <Button href="#business-report" variant="outline" size="sm" iconStart={Receipt}>
                {tExport("datasets.business-report")}
              </Button>
            ) : null}
            {has("Purchasing.ReceiveGoods") && has("Purchasing.View") ? (
              <Button href="/admin/purchases" variant="outline" size="sm" iconStart={Boxes}>
                {t("receive")}
              </Button>
            ) : null}
            {has("Finance.ManageExpenses") ? (
              <Button href="/admin/expenses#new-expense" variant="outline" size="sm" iconStart={Receipt}>
                {t("quickExpense")}
              </Button>
            ) : null}
            {has("Sales.CreatePOS") ? (
              <Button href={CASHIER_HOME} variant="primary" size="sm" iconStart={ScanBarcode}>
                {t("newSale")}
              </Button>
            ) : null}
          </>
        }
      />
      <PeriodSwitch key={`${values.from}|${values.to}`} period={period} from={values.from} to={values.to} onChange={set} />
      {range ? <Content from={range.from} to={range.to} /> : <p className="text-body text-text-2">{t("pickRange")}</p>}
      {showReport ? (
        <div id="business-report" className="scroll-mt-24">
          <ExportSection key={`${range?.from}-${range?.to}`} datasets={["business-report"]} initialRange={range ?? undefined} />
        </div>
      ) : null}
    </>
  );
}
