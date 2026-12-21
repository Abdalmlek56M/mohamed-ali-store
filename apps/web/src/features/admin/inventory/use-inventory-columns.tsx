"use client";

import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Badge } from "@/components/ds/Badge";
import { ConditionBadge } from "@/components/ds/ConditionBadge";
import { StatusBadge } from "@/components/ds/StatusBadge";
import type { StatusTone } from "@/components/ds/status-badge-rules";
import { ChevronDownIcon, ChevronStartIcon } from "@/components/ds/icons";
import { Link } from "@/i18n/navigation";
import { formatEgp } from "@/lib/format";
import type { Category } from "../categories/categories-api";
import type { Partner } from "../expenses/expenses-api";
import { BuildStatusBadge } from "../builds/BuildStatusBadge";
import { IconButton } from "../kit/Button";
import type { Column } from "../kit/DataTable";
import { usePermissions } from "../use-permissions";
import { PARTNERS_ENABLED } from "../partner-feature";
import { InventoryShortcuts } from "./InventoryShortcuts";
import type { StockItem } from "./inventory-api";
import { categoryPath, expectedProfit, itemCost, itemPartner, photosTooFew, stockAge, stockState, type StockAge, type StockRow } from "./inventory-rules";

interface ColumnsInput {
  tree: readonly Category[];
  partners: readonly Partner[];
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /** Opens or closes the parts of a build. */
  onToggleBuild: (id: string) => void;
  onQuickEdit: (item: StockItem) => void;
  onToggleHidden: (item: StockItem) => void;
  /** The item whose visibility is being changed right now. */
  busyId: string | null;
}

/** The badge tone of an item's time in stock; a fresh item shows plain text. */
const AGE_TONES: Record<Exclude<StockAge, "fresh">, StatusTone> = { slow: "warning", stale: "danger" };

const asCondition = (condition: string) => (condition === "New" ? "New" : "Used");

/** The inventory list columns; cost, profit and partner appear only for staff who may see them, and only when the API sent the values. */
export function useInventoryColumns({ tree, partners, selected, onToggle, onToggleBuild, onQuickEdit, onToggleHidden, busyId }: ColumnsInput): Column<StockRow>[] {
  const t = useTranslations("admin.inventory");
  const locale = useLocale();
  const { has } = usePermissions();
  const none = <span className="text-text-3">{t("none")}</span>;
  const money = (value: number | null) => (value === null ? none : <span className="whitespace-nowrap font-bold">{formatEgp(value, locale)}</span>);

  // A build header row has its own cells in a few columns; every other column is empty for it, and an item row uses its item.
  const forItem = (cell: (item: StockItem, underBuild: boolean) => ReactNode) => (row: StockRow) => (row.kind === "item" ? cell(row.item, row.underBuild) : null);

  const columns: Column<StockRow>[] = [
    {
      key: "select",
      header: t("columns.pick"),
      cell: forItem((item) => (
        <label className="grid size-11 cursor-pointer place-items-center rounded-xl bg-surface md:size-6 md:bg-transparent">
          <input
            type="checkbox" checked={selected.has(item.id)} onChange={() => onToggle(item.id)} aria-label={t("pickRow", { code: item.code })}
            className="size-5 cursor-pointer accent-primary"
          />
        </label>
      ))
    },
    {
      key: "code",
      header: t("columns.code"),
      cell: (row) => row.kind === "build" ? (
        <Link href={`/admin/builds/${row.build.id}`} dir="ltr" className="inline-block min-h-8 whitespace-nowrap font-mono text-[13px] font-bold text-link hover:text-text">
          {row.build.code}
        </Link>
      ) : (
        <Link href={`/admin/inventory/${row.item.id}`} dir="ltr" className="inline-block min-h-8 whitespace-nowrap font-mono text-[13px] font-bold text-link hover:text-text">
          {row.item.code}
        </Link>
      )
    },
    {
      key: "model",
      phoneSlot: "title",
      header: t("columns.model"),
      phoneFull: true,
      cell: (row) => row.kind === "build" ? (
        <span className="flex items-center gap-1.5">
          <IconButton
            icon={row.open ? ChevronDownIcon : ChevronStartIcon} size="sm" label={t(row.open ? "build.collapse" : "build.expand", { name: row.build.name })}
            aria-expanded={row.open} onClick={() => onToggleBuild(row.build.id)}
          />
          <span dir="auto" className="max-w-52 truncate font-bold [unicode-bidi:isolate]">{row.build.name}</span>
          <span className="whitespace-nowrap text-xs text-text-3">{t("build.parts", { count: row.count })}</span>
        </span>
      ) : (
        <Link href={`/admin/inventory/${row.item.id}`} title={row.item.modelName} className={`block font-bold hover:text-link md:max-w-56 md:truncate max-md:py-1 [overflow-wrap:anywhere] ${row.underBuild ? "ms-5" : ""}`}>
          <bdi>{row.item.modelName}</bdi>
          {row.item.excludedFromStockValue === true ? <span className="ms-2 align-middle"><StatusBadge tone="neutral">{t("excludedBadge")}</StatusBadge></span> : null}
        </Link>
      )
    },
    {
      key: "shortcuts",
      phoneSlot: "actions",
      header: t("columns.shortcuts"),
      phoneFull: true,
      cell: forItem((item) => <InventoryShortcuts item={item} onQuickEdit={onQuickEdit} onToggleHidden={onToggleHidden} busy={busyId === item.id} />)
    },
    { key: "category", header: t("columns.category"), cell: forItem((item) => <span className="text-caption text-text-2 md:whitespace-nowrap">{categoryPath(tree, item.categoryId) || t("none")}</span>) },
    { key: "condition", header: t("columns.condition"), cell: forItem((item) => <ConditionBadge condition={asCondition(item.condition)} />) },
    {
      key: "count",
      header: t("columns.count"),
      align: "end",
      cell: forItem((item) => (
        <span className="inline-flex flex-col items-end gap-1">
          <span className="font-price font-bold tabular-nums text-text">{item.availableCount}</span>
          {item.maxDisplayedCount != null && item.maxDisplayedCount < item.availableCount ? (
            <Badge tone="brand">{t("shownCount", { shown: item.maxDisplayedCount, total: item.availableCount })}</Badge>
          ) : null}
        </span>
      ))
    }
  ];

  if (has("Inventory.ViewCosts")) {
    columns.push({ key: "cost", header: t("columns.cost"), align: "end", cell: forItem((item) => money(itemCost(item))) });
  }
  columns.push({ key: "price", header: t("columns.price"), align: "end", cell: forItem((item) => money(item.prices.inBuild)) });
  if (has("Inventory.ViewCosts")) {
    columns.push({
      key: "profit",
      header: t("columns.profit"),
      align: "end",
      cell: forItem((item) => {
        const profit = expectedProfit(item);
        return profit === null ? none : <span className={`whitespace-nowrap font-bold ${profit < 0 ? "text-danger" : ""}`}>{formatEgp(profit, locale)}</span>;
      })
    });
  }
  if (PARTNERS_ENABLED && has("Finance.ViewReports")) {
    columns.push({
      key: "partner",
      header: t("columns.partner"),
      cell: forItem((item) => {
        const partner = itemPartner(item, partners);
        return partner ? <span className="whitespace-nowrap">{t("partnerShare", { name: partner.name, percent: partner.percent })}</span> : none;
      })
    });
  }
  columns.push(
    {
      key: "status",
      header: t("columns.status"),
      cell: (row) => row.kind === "build" ? <BuildStatusBadge status={row.build.status} /> : <span className="whitespace-nowrap">{t(`state.${stockState(row.item)}`)}</span>
    },
    {
      key: "visibility",
      header: t("columns.visibility"),
      cell: forItem((item) => item.isHidden || !photosTooFew(item)
        ? <span className={`whitespace-nowrap ${item.isHidden ? "text-text-3" : ""}`}>{item.isHidden ? t("hidden") : t("shown")}</span>
        : <span title={t("needsPhotosHint")}><StatusBadge tone="warning">{t("needsPhotos")}</StatusBadge></span>)
    },
    {
      key: "days",
      header: t("columns.days"),
      align: "end",
      cell: forItem((item) => {
        const age = stockAge(item.daysInStock, item.availableCount);
        const text = t("days", { count: item.daysInStock });
        return age === "fresh" ? <span className="whitespace-nowrap">{text}</span> : <StatusBadge tone={AGE_TONES[age]}>{text}</StatusBadge>;
      })
    }
  );
  return has("Inventory.StockAdjust") ? columns : columns.filter((column) => column.key !== "pick");
}
