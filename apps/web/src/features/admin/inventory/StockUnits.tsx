"use client";

import { Layers, Printer, ScanBarcode, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { TextField } from "@/components/ds/TextField";
import { Pager } from "../kit/Pager";
import { IconButton as DsIconButton } from "@/components/ds/IconButton";
import { formatDate, formatEgp } from "@/lib/format";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { PartnersFailed } from "../stock/PartnersFailed";
import { partnerShare } from "../stock/stock-fields";
import { loadedPartners, type PartnerSource } from "../stock/use-partners";
import { PARTNERS_ENABLED } from "../partner-feature";
import { SerialStickerDialog } from "./SerialStickerDialog";
import { UnitPartnerDialog } from "./UnitPartnerDialog";
import { UnitSerialDialog } from "./UnitSerialDialog";
import { setUnitExcluded, type StockItem, type StockUnit } from "./inventory-api";
import { leftOutOfStockValue, unitStatusKey } from "./inventory-rules";
import { StatusBadge } from "@/components/ds/StatusBadge";
import { BanIcon, CheckIcon, SwapIcon } from "@/components/ds/icons";
import { IconButton } from "../kit/Button";
import { useToast } from "../kit/Toast";
import type { StickerEntry } from "./serial-sticker-rules";

const READY = (units: readonly StockUnit[]) => ({ status: "ready", data: units }) as const;

/** The item's units: status, serial and received date; the cost (when the server sent it) and the partner with their share; the unit's actions. */
export function StockUnits({ item, partners, canAssign, canEditStockValue, canEditSerial, showCosts, onChanged, onStale }: {
  item: StockItem;
  /** `null` when the staff member cannot read partners. */
  partners: PartnerSource | null;
  canAssign: boolean;
  /** May leave a unit out of the stock value (sees costs and may adjust stock). */
  canEditStockValue: boolean;
  /** May scan or update serial numbers on units. */
  canEditSerial?: boolean;
  showCosts: boolean;
  onChanged: () => Promise<void>;
  onStale: () => void;
}) {
  const t = useTranslations("admin.inventory.units");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const positions = useMemo(() => new Map(item.units.map((unit, index) => [unit.id, index])), [item.units]);
  const needle = query.trim().toUpperCase();
  const matches = needle ? item.units.filter(unit => unit.serialNumber?.toUpperCase().includes(needle)) : item.units;
  const current = Math.max(1, Math.min(page, Math.ceil(matches.length / pageSize)));
  const shown = matches.slice((current - 1) * pageSize, current * pageSize);
  const toast = useToast();
  const [editing, setEditing] = useState<StockUnit | null>(null);
  const [editingSerial, setEditingSerial] = useState<{ unit: StockUnit; index: number } | null>(null);
  const [stickerEntries, setStickerEntries] = useState<StickerEntry[] | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const none = <span className="text-text-3">{t("none")}</span>;

  function openAllStickers() {
    const entries: StickerEntry[] = matches.map((unit) => ({
      serial: unit.serialNumber?.trim() ?? "",
      code: item.code,
      modelName: item.modelName,
      copies: 1
    }));
    if (entries.length) setStickerEntries(entries);
  }

  function openUnitSticker(unit: StockUnit) {
    setStickerEntries([
      {
        serial: unit.serialNumber?.trim() ?? "",
        code: item.code,
        modelName: item.modelName,
        copies: 1
      }
    ]);
  }

  /** Leaves the unit out of the stock value or counts it again; the unit stays in stock and sellable. */
  async function toggleExcluded(unit: StockUnit) {
    setTogglingId(unit.id);
    try {
      await setUnitExcluded(unit.id, unit.excludedFromStockValue !== true);
      await onChanged();
      toast(t("stockValueDone"));
    } catch {
      toast(t("stockValueFailed"), "error");
    } finally {
      setTogglingId(null);
    }
  }

  // Status, serial and date share one column, so the table fits a narrow screen without scrolling sideways.
  const columns: Column<StockUnit>[] = [
    {
      key: "unit",
      header: t("columns.unit"),
      cell: (unit) => (
        <span className="flex min-w-0 flex-col items-start gap-1">
          <span className="flex flex-wrap items-center gap-1.5">
            {unit.status === "AwaitingStockReview" ? (
              <StatusBadge tone="warning">{t("status.AwaitingStockReview")}</StatusBadge>
            ) : <span className="whitespace-nowrap font-bold">{t(`status.${unitStatusKey(unit.status)}`)}</span>}
            {leftOutOfStockValue(item, unit) ? <StatusBadge tone="neutral">{t("excludedBadge")}</StatusBadge> : null}
          </span>
          {unit.serialNumber ? (
            <span className="text-xs text-text-3">{t("columns.serial")} <bdi dir="ltr" className="break-all font-mono text-text">{unit.serialNumber}</bdi></span>
          ) : null}
          <span className="text-xs text-text-3">{t("received", { date: formatDate(unit.receivedAtUtc, locale) })}</span>
        </span>
      )
    }
  ];
  // The cost (for staff who see it) with the partner under it (only when partners are enabled or costs are visible).
  if (showCosts || PARTNERS_ENABLED) {
    columns.push({
      key: "purchase",
      header: t(showCosts ? "columns.purchase" : "columns.partner"),
      cell: (unit) => {
        const partner = PARTNERS_ENABLED ? loadedPartners(partners).find((entry) => entry.id === unit.partnerId) : undefined;
        const cost = showCosts && unit.acquisitionCost !== null ? unit.acquisitionCost : null;
        if (cost === null && !partner) return none;
        return (
          <span className="flex min-w-0 flex-col items-start gap-0.5">
            {cost === null ? null : <span className="whitespace-nowrap font-bold">{formatEgp(cost, locale)}</span>}
            {partner ? <span className="text-xs text-text-3">{t("partnerShare", { name: partner.name, percent: partnerShare(partner, unit.partnerPercentOverride) })}</span> : null}
          </span>
        );
      }
    });
  }
  columns.push(actionsColumn((unit) => {
    const idx = positions.get(unit.id)!;
    return (
      <span className="flex items-center gap-1">
        {canEditSerial ? (
          <DsIconButton
            icon={ScanBarcode}
            size="sm"
            variant="outline"
            label={t("editSerial")}
            onClick={() => setEditingSerial({ unit, index: idx })}
          />
        ) : null}
        <DsIconButton
          icon={Printer}
          size="sm"
          variant="outline"
          label={t("sticker")}
          onClick={() => openUnitSticker(unit)}
        />
        {canAssign && partners ? <IconButton icon={SwapIcon} size="sm" label={t("changePartner")} onClick={() => setEditing(unit)} /> : null}
        {canEditStockValue ? (
          <IconButton
            icon={unit.excludedFromStockValue === true ? CheckIcon : BanIcon} size="sm" loading={togglingId === unit.id}
            label={t(unit.excludedFromStockValue === true ? "countInStockValue" : "excludeFromStockValue")} onClick={() => void toggleExcluded(unit)}
          />
        ) : null}
      </span>
    );
  }));

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 flex items-center gap-2 font-display text-h3 font-bold text-text">
          <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-link"><Layers size={19} aria-hidden /></span>
          {t("title", { count: item.units.length })}
        </h2>
        <DsIconButton type="button" variant="outline" icon={Printer} label={needle ? t("printMatches", { count: matches.length }) : t("printAll")} onClick={openAllStickers} disabled={!matches.length} />
      </div>
      {(query || item.units.some(unit => unit.serialNumber)) && (
        <TextField type="search" label={t("search")} placeholder={t("search")} hideLabel startIcon={Search} value={query}
          onChange={event => { setQuery(event.target.value); setPage(1); }}
          onClear={() => { setQuery(""); setPage(1); }} />
      )}
      {(matches.length > pageSize || needle) && (
        <Pager info={{ page: current, pageSize, total: matches.length }} onPage={setPage} />
      )}
      {partners?.state.status === "error" ? <PartnersFailed onRetry={partners.reload} /> : null}
      <DataTable label={t("title", { count: item.units.length })} columns={columns} state={READY(shown)} onRetry={onStale} rowKey={(unit) => unit.id} empty={t(needle ? "noMatch" : "empty")} />
      {editing && partners ? (
        <UnitPartnerDialog key={editing.id} unit={editing} partners={partners} onSaved={onChanged} onStale={onStale} onClose={() => setEditing(null)} />
      ) : null}
      {editingSerial ? (
        <UnitSerialDialog
          key={editingSerial.unit.id}
          unit={editingSerial.unit}
          itemCode={item.code}
          unitIndex={editingSerial.index}
          onSaved={onChanged}
          onClose={() => setEditingSerial(null)}
        />
      ) : null}
      {stickerEntries ? (
        <SerialStickerDialog
          initialEntries={stickerEntries}
          defaultCode={item.code}
          defaultModelName={item.modelName}
          onClose={() => setStickerEntries(null)}
        />
      ) : null}
    </div>
  );
}
