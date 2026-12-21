import { Banknote, Boxes, Handshake, ShoppingBag, TrendingUp, Wallet } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { StatCard } from "@/components/ds/StatCard";
import { formatEgp } from "@/lib/format";
import type { DashboardData } from "./dashboard-api";
import { PARTNERS_ENABLED } from "../partner-feature";
import { changeDirection } from "./dashboard-rules";

/** The six headline numbers: period sales, net profit and orders (against the previous period), and the shop now. */
export function KpiCards({ data }: { data: DashboardData }) {
  const t = useTranslations("admin.dashboard.kpi");
  const locale = useLocale();
  const money = (amount: number) => formatEgp(amount, locale);
  const { current, changes, snapshot } = data;

  const deltaOf = (value: number | null) => {
    const direction = changeDirection(value);
    if (direction === null || value === null) return undefined;
    return {
      text: `${Math.abs(value)}%`,
      trend: direction === "up" ? ("up" as const) : direction === "down" ? ("down" as const) : ("flat" as const)
    };
  };

  return (
    <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 ${PARTNERS_ENABLED ? "xl:grid-cols-6" : "xl:grid-cols-5"}`}>
      <StatCard
        label={t("sales")}
        value={money(current.grossSales)}
        href="/admin/orders"
        icon={TrendingUp}
        delta={deltaOf(changes.grossSales)}
        hint={changes.grossSales === null ? t("noComparison") : undefined}
      />
      {current.netProfit !== null ? <StatCard
        label={t("netProfit")}
        value={money(current.netProfit)}
        href="#business-report"
        icon={Wallet}
        delta={deltaOf(changes.netProfit)}
        hint={changes.netProfit === null ? t("noComparison") : undefined}
      /> : null}
      <StatCard
        label={t("orders")}
        value={String(current.orders)}
        href="/admin/orders"
        icon={ShoppingBag}
        hint={t("averageOrder", { amount: money(current.averageOrder) })}
      />
      {snapshot.stockValueAtCost !== null ? <StatCard
        label={t("stockValue")}
        value={money(snapshot.stockValueAtCost)}
        href="/admin/inventory"
        icon={Boxes}
        hint={t("atCost")}
      /> : null}
      {PARTNERS_ENABLED && snapshot.partnerDues !== null ? (
        <StatCard
          label={t("partnerDues")}
          value={money(snapshot.partnerDues)}
          href="/admin/partners"
          icon={Handshake}
          hint={t("partnerDuesNote")}
        />
      ) : null}
      {snapshot.cashAvailable !== null ? <StatCard
        label={t("cash")}
        value={money(snapshot.cashAvailable)}
        href="/admin/accounts"
        icon={Banknote}
        hint={t("cashNote")}
        className="border-primary/40 bg-primary-soft/30"
      /> : null}
    </div>
  );
}
