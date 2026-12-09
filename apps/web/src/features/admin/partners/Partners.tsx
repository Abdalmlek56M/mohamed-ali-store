"use client";

import { Boxes, Handshake, Plus, RotateCcw, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { StatCard } from "@/components/ds/StatCard";
import { formatEgp } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { cairoToday } from "../dashboard/dashboard-rules";
import { fetchPartners, type Partner } from "../expenses/expenses-api";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { PageHeader } from "../kit/PageHeader";
import { RowAction } from "../kit/RowAction";
import { useReveal } from "../kit/use-reveal";
import { useUrlFilters } from "../kit/use-url-filters";
import { usePermissions } from "../use-permissions";
import { MonthClosePanel } from "./MonthClosePanel";
import { NewPartnerDialog } from "./NewPartnerDialog";
import { basisKey, partnerTotals } from "./partner-rules";
import { PartnerDetail } from "./PartnerDetail";

const FILTERS = { partner: "" };

/** ADM-Partners: the partners with their capital and what they are owed, and the picked partner below. */
export function Partners() {
  const t = useTranslations("admin.partners");
  const basis = useTranslations("admin.partners.form.bases");
  const locale = useLocale();
  const { has } = usePermissions();
  const { values, set } = useUrlFilters(FILTERS);
  const { state, reload } = useLoad(fetchPartners);
  const [today] = useState(() => cairoToday(new Date()));
  const [creating, setCreating] = useState(false);
  const detailRef = useReveal<HTMLDivElement>(values.partner || null);
  const totals = useMemo(() => (state.status === "ready" ? partnerTotals(state.data) : null), [state]);
  const canManage = has("Finance.ManagePartnerAgreements");
  const money = (value: number) => <span className="whitespace-nowrap font-price">{formatEgp(value, locale)}</span>;

  const columns: Column<Partner>[] = [
    {
      key: "name",
      header: t("columns.name"),
      cell: (partner) => (
        <button
          type="button"
          aria-current={values.partner === partner.id ? "true" : undefined}
          onClick={() => set({ partner: partner.id })}
          className={`min-h-8 text-start font-semibold transition-colors duration-120 ease-standard hover:text-link hover:underline ${
            values.partner === partner.id ? "text-link" : "text-text"
          }`}
        >
          <span dir="auto" className="[unicode-bidi:isolate]">
            {partner.name}
          </span>
        </button>
      )
    },
    { key: "basis", header: t("columns.basis"), cell: (partner) => <span className="whitespace-nowrap">{basis(basisKey(partner.basis))}</span> },
    { key: "percent", header: t("columns.percent"), align: "end", cell: (partner) => <span className="font-price">{t("percent", { percent: partner.defaultPercent })}</span> },
    { key: "capital", header: t("columns.capital"), align: "end", cell: (partner) => money(partner.capitalBalance) },
    { key: "units", header: t("columns.units"), align: "end", cell: (partner) => <span className="font-price">{partner.unsoldFinancedUnits}</span> },
    { key: "due", header: t("columns.due"), align: "end", cell: (partner) => <span className={partner.due > 0 ? "font-bold text-text" : "text-text-3"}>{money(partner.due)}</span> },
    {
      key: "active",
      header: t("columns.active"),
      cell: (partner) => <Badge tone={partner.isActive ? "success" : "neutral"}>{partner.isActive ? t("active") : t("inactive")}</Badge>
    },
    actionsColumn((partner) => (
      <RowAction kind={canManage ? "viewEdit" : "view"} subject={partner.name} current={values.partner === partner.id} onClick={() => set({ partner: partner.id })} />
    ))
  ];

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          canManage ? (
            <Button variant="primary" size="sm" iconStart={Plus} onClick={() => setCreating(true)}>
              {t("new")}
            </Button>
          ) : null
        }
      />
      {totals ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard label={t("kpi.capital")} value={formatEgp(totals.capital, locale)} icon={Wallet} />
          <StatCard label={t("kpi.due")} value={formatEgp(totals.due, locale)} icon={Handshake} />
          <StatCard label={t("kpi.recoverable")} value={formatEgp(totals.recoverable, locale)} icon={RotateCcw} />
          <StatCard label={t("kpi.units")} value={String(totals.unsoldUnits)} icon={Boxes} />
        </div>
      ) : null}
      <DataTable label={t("title")} columns={columns} state={state} onRetry={reload} rowKey={(partner) => partner.id} empty={t("empty")} onRowClick={(partner) => set({ partner: partner.id })} />
      <div ref={detailRef} className="scroll-mt-20 empty:hidden">
        {values.partner ? <PartnerDetail key={values.partner} id={values.partner} today={today} onClose={() => set({ partner: "" })} onChanged={reload} /> : null}
      </div>
      {state.status === "ready" && canManage ? <MonthClosePanel today={today} onClosed={reload} /> : null}
      {creating ? <NewPartnerDialog today={today} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); reload(); }} /> : null}
    </>
  );
}
