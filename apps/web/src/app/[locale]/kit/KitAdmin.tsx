"use client";

import { Download, LayoutDashboard, Package, Receipt, Settings, ShoppingBag, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AdminShell, type AdminNavItem } from "@/components/ds/AdminShell";
import { Avatar } from "@/components/ds/Avatar";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { DataTable, type DataColumn, type SortState } from "@/components/ds/DataTable";
import { EmptyState } from "@/components/ds/EmptyState";
import { FilterBar, type ActiveFilter } from "@/components/ds/FilterBar";
import { Pagination } from "@/components/ds/Pagination";
import { Price } from "@/components/ds/Price";
import { Select } from "@/components/ds/Select";
import { StatCard } from "@/components/ds/StatCard";
import { formatAmount } from "@/lib/format";
import { KitControls } from "./KitControls";
import { KitBlock, KitCell, KitSection } from "./KitSection";

type OrderStatus = "pending" | "delivered" | "cancelled";

interface Order {
  id: string;
  customer: string;
  status: OrderStatus;
  total: number;
  date: string;
}

const ORDERS: Order[] = [
  { id: "MA-1042", customer: "Ahmed Hassan", status: "pending", total: 18900, date: "2026-11-25" },
  { id: "MA-1041", customer: "Mona Ibrahim", status: "delivered", total: 4800, date: "2026-11-24" },
  { id: "MA-1040", customer: "Karim Adel", status: "delivered", total: 41500, date: "2026-11-24" },
  { id: "MA-1039", customer: "Sara Youssef", status: "cancelled", total: 1650, date: "2026-11-23" },
  { id: "MA-1038", customer: "Omar Khaled", status: "pending", total: 24900, date: "2026-11-23" },
  { id: "MA-1037", customer: "Nour Mostafa", status: "delivered", total: 2950, date: "2026-11-22" }
];

const STATUS_TONE: Record<OrderStatus, BadgeTone> = { pending: "warning", delivered: "success", cancelled: "danger" };

export function KitAdmin() {
  const t = useTranslations("kit");
  const [sort, setSort] = useState<SortState>({ columnId: "date", direction: "desc" });
  const [selected, setSelected] = useState<string[]>(["MA-1041"]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const currency = t("s.currency");

  const statusLabel: Record<OrderStatus, string> = { pending: t("s.pending"), delivered: t("s.delivered"), cancelled: t("s.cancelled") };

  const rows = ORDERS.filter((order) => (status ? order.status === status : true) && (search ? `${order.id} ${order.customer}`.toLowerCase().includes(search.toLowerCase()) : true)).sort((a, b) => {
    const direction = sort.direction === "asc" ? 1 : -1;
    if (sort.columnId === "total") return (a.total - b.total) * direction;
    if (sort.columnId === "customer") return a.customer.localeCompare(b.customer) * direction;
    return a.date.localeCompare(b.date) * direction;
  });

  const columns: DataColumn<Order>[] = [
    { id: "id", header: t("d.admin.order"), cell: (row) => <bdi className="font-price font-semibold">#{row.id}</bdi> },
    {
      id: "customer",
      header: t("d.admin.customer"),
      sortable: true,
      cell: (row) => (
        <span className="flex items-center gap-2">
          <Avatar name={row.customer} size="sm" />
          <bdi>{row.customer}</bdi>
        </span>
      )
    },
    { id: "status", header: t("d.admin.status"), cell: (row) => <Badge tone={STATUS_TONE[row.status]}>{statusLabel[row.status]}</Badge> },
    { id: "total", header: t("d.admin.total"), sortable: true, align: "end", cell: (row) => <Price amount={row.total} size="sm" className="items-end" /> },
    { id: "date", header: t("d.admin.date"), sortable: true, cell: (row) => <bdi className="font-price tabular-nums text-text-2">{row.date}</bdi> }
  ];

  const nav: AdminNavItem[] = [
    { id: "dashboard", label: t("d.admin.dashboard"), href: "/", icon: LayoutDashboard },
    { id: "orders", label: t("d.admin.orders"), href: "/", icon: Receipt, active: true },
    { id: "products", label: t("d.admin.products"), href: "/", icon: Package },
    { id: "customers", label: t("d.admin.customers"), href: "/", icon: Users },
    { id: "inventory", label: t("d.admin.inventory"), href: "/", icon: ShoppingBag },
    { id: "settings", label: t("d.admin.settings"), href: "/", icon: Settings }
  ];

  const active: ActiveFilter[] = status ? [{ id: "status", label: statusLabel[status as OrderStatus] }] : [];
  const rowActions = () => [
    { id: "view", label: t("d.admin.view") },
    { id: "edit", label: t("d.admin.edit") },
    { id: "cancel", label: t("d.admin.cancelOrder"), tone: "danger" as const, separatorBefore: true }
  ];

  return (
    <KitSection id="admin" title={t("section.admin")}>
      <KitBlock title="AdminShell · FilterBar · DataTable" note={t("d.admin.shellNote")}>
        <div className="overflow-x-auto rounded-lg border border-border">
          <AdminShell nav={nav} title={t("d.admin.orders")} brandHref="/" topEnd={<KitControls />} className="min-w-xl">
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label={t("d.admin.salesToday")} value={`${formatAmount(48250)} ${currency}`} icon={Receipt} delta={{ text: "12%", trend: "up" }} hint={t("d.admin.vsYesterday")} />
                <StatCard label={t("d.admin.orders")} value="126" icon={ShoppingBag} delta={{ text: "3%", trend: "down" }} hint={t("d.admin.vsYesterday")} />
                <StatCard label={t("d.admin.lowStock")} value="8" icon={Package} delta={{ text: "0", trend: "flat" }} />
                <StatCard label={t("d.admin.newCustomers")} value="14" icon={Users} hint={t("d.admin.thisWeek")} />
              </div>
              <FilterBar
                search={{ value: search, onChange: setSearch, label: t("d.admin.searchOrders"), placeholder: t("d.admin.searchPlaceholder") }}
                active={active}
                onRemoveFilter={() => setStatus("")}
                onClearAll={() => {
                  setStatus("");
                  setSearch("");
                }}
                actions={
                  <Button variant="outline" iconStart={Download}>
                    {t("d.admin.export")}
                  </Button>
                }
              >
                <Select label={t("d.admin.status")} hideLabel value={status} onChange={(event) => setStatus(event.target.value)} wrapperClassName="w-44">
                  <option value="">{t("d.admin.allStatuses")}</option>
                  <option value="pending">{statusLabel.pending}</option>
                  <option value="delivered">{statusLabel.delivered}</option>
                  <option value="cancelled">{statusLabel.cancelled}</option>
                </Select>
              </FilterBar>
              <DataTable
                label={t("d.admin.orders")}
                columns={columns}
                rows={rows}
                getRowId={(row) => row.id}
                sort={sort}
                onSortChange={setSort}
                selectedIds={selected}
                onSelectionChange={setSelected}
                rowActions={rowActions}
                empty={<EmptyState icon={Receipt} title={t("d.admin.noOrders")} description={t("d.admin.noOrdersText")} />}
                footer={<Pagination page={page} pageSize={6} total={310} onPageChange={setPage} />}
              />
            </div>
          </AdminShell>
        </div>
      </KitBlock>

      <KitBlock title="StatCard">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KitCell caption="up">
            <StatCard label={t("d.admin.salesToday")} value={`${formatAmount(48250)} ${currency}`} icon={Receipt} delta={{ text: "12%", trend: "up" }} hint={t("d.admin.vsYesterday")} />
          </KitCell>
          <KitCell caption="down">
            <StatCard label={t("d.admin.orders")} value="126" icon={ShoppingBag} delta={{ text: "3%", trend: "down" }} hint={t("d.admin.vsYesterday")} />
          </KitCell>
          <KitCell caption="flat · hint">
            <StatCard label={t("d.admin.newCustomers")} value="14" icon={Users} hint={t("d.admin.thisWeek")} />
          </KitCell>
          <KitCell caption={t("state.loading")}>
            <StatCard label={t("d.admin.salesToday")} value="" icon={Receipt} loading />
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title={`DataTable · ${t("state.loading")} · ${t("state.empty")}`}>
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <KitCell caption={t("state.loading")}>
            <DataTable label={t("d.admin.orders")} columns={columns} rows={[]} getRowId={(row) => row.id} loading loadingRows={4} selectedIds={[]} onSelectionChange={() => undefined} />
          </KitCell>
          <KitCell caption={t("state.empty")}>
            <DataTable
              label={t("d.admin.orders")}
              columns={columns}
              rows={[]}
              getRowId={(row) => row.id}
              empty={<EmptyState icon={Receipt} title={t("d.admin.noOrders")} description={t("d.admin.noOrdersText")} />}
            />
          </KitCell>
        </div>
      </KitBlock>
    </KitSection>
  );
}
