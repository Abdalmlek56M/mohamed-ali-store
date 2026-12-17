"use client";

import { Ban, Check, Eye, Plus, Printer } from "lucide-react";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { useCallback, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { useLoad, type Load } from "@/lib/hooks/use-load";
import { fetchCategories } from "../categories/categories-api";
import { parentOptions } from "../categories/category-rules";
import { DataTable } from "../kit/DataTable";
import { FilterBar, FilterSelect, SearchBox } from "../kit/FilterBar";
import { PageHeader } from "../kit/PageHeader";
import { Pager } from "../kit/Pager";
import { ReportPrintBar } from "../kit/ReportPrintBar";
import { datasetExportHref } from "../stocktake/stocktake-api";
import { useToast } from "../kit/Toast";
import { pageNumber } from "../kit/url-filters";
import { useUrlFilters } from "../kit/use-url-filters";
import { PartnersFailed } from "../stock/PartnersFailed";
import { loadedPartners, usePartners } from "../stock/use-partners";
import { usePermissions } from "../use-permissions";
import { fetchStockItems, setItemsHidden, type StockItem } from "./inventory-api";
import { countTooFewPhotos, groupByBuild, photosTooFew, pickedIds, triState, type StockRow } from "./inventory-rules";
import { InventoryBuilds } from "./InventoryBuilds";
import { QuickEditSheet } from "./QuickEditSheet";
import { SerialStickerDialog } from "./SerialStickerDialog";
import { useInventoryColumns } from "./use-inventory-columns";

const FILTERS = { q: "", category: "", condition: "", stock: "", hidden: "", page: "1" };

/** ADM-Inventory: the stock list with filters and bulk hide/show, and each row opens the item page. */
export function Inventory() {
  const t = useTranslations("admin.inventory");
  const locale = useLocale();
  const isAr = locale === "ar";
  const toast = useToast();
  const { has } = usePermissions();
  const { values, set } = useUrlFilters(FILTERS);
  const page = pageNumber(values.page);
  const partnerSource = usePartners(has("Finance.ViewReports"));
  const partners = loadedPartners(partnerSource);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [quickEdit, setQuickEdit] = useState<StockItem | null>(null);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const categories = useLoad(useCallback(() => fetchCategories().catch(() => []), []));
  const tree = useMemo(() => (categories.state.status === "ready" ? categories.state.data : []), [categories.state]);

  const { state, reload } = useLoad(useCallback(() => fetchStockItems({
    search: values.q || undefined,
    categoryId: values.category || undefined,
    condition: values.condition || undefined,
    inStock: triState(values.stock),
    hidden: triState(values.hidden),
    page
  }), [values.q, values.category, values.condition, values.stock, values.hidden, page]));

  const items = useMemo<readonly StockItem[]>(() => (state.status === "ready" ? state.data.items : []), [state]);
  const picked = pickedIds(selected, items);
  const rows = useMemo(() => groupByBuild(items, collapsed), [items, collapsed]);
  const tableState: Load<readonly StockRow[]> = state.status === "ready" ? { status: "ready", data: rows } : state;

  const columns = useInventoryColumns({
    tree,
    partners,
    selected,
    onToggle: (id) => setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    }),
    onToggleBuild: (id) => setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    }),
    onQuickEdit: setQuickEdit,
    onToggleHidden: (item) => void toggleHidden(item),
    busyId: togglingId
  });

  /** The shortcut of one row: hide or show this item in the store with one press. */
  async function toggleHidden(item: StockItem) {
    setTogglingId(item.id);
    try {
      await setItemsHidden([item.id], !item.isHidden);
      toast(item.isHidden && photosTooFew(item) ? t("bulk.shownNeedsPhotos") : t(item.isHidden ? "bulk.shownDone" : "bulk.hiddenDone", { count: 1 }));
      reload();
    } catch {
      toast(t("bulk.failed"), "error");
    } finally {
      setTogglingId(null);
    }
  }

  async function setHidden(hidden: boolean) {
    setBusy(true);
    try {
      await setItemsHidden(picked, hidden);
      const short = hidden ? 0 : countTooFewPhotos(items.filter((item) => picked.includes(item.id)));
      toast(short > 0 ? t("bulk.shownSomeNeedPhotos", { short }) : t(hidden ? "bulk.hiddenDone" : "bulk.shownDone", { count: picked.length }));
      setSelected(new Set());
      reload();
    } catch {
      toast(t("bulk.failed"), "error");
    } finally {
      setBusy(false);
    }
  }

  const categoryOptions = parentOptions(tree, null).map((option) => ({ value: option.id, label: `${"— ".repeat(option.depth)}${option.name}` }));
  const triOptions = (key: "stock" | "hidden") => [
    { value: "", label: t(`filters.${key}.all`) },
    { value: "true", label: t(`filters.${key}.yes`) },
    { value: "false", label: t(`filters.${key}.no`) }
  ];

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <>
            <ReportPrintBar
              dataset="stock-items"
              pdfTitle={t("title")}
              excelHref={datasetExportHref("stock-items", "xlsx")}
              xmlHref={datasetExportHref("stock-items", "xml")}
              csvHref={datasetExportHref("stock-items", "csv")}
            />
            <Button variant="outline" size="sm" iconStart={Printer} onClick={() => setStickerOpen(true)}>
              {isAr ? "طباعة استيكر" : "Print Sticker"}
            </Button>
            {has("Purchasing.CreateOrder") ? (
              <Button href="/admin/purchases/new" variant="outline" size="sm" iconStart={Plus}>
                {t("newPurchase")}
              </Button>
            ) : null}
            {has("Catalog.ManageProducts") ? (
              <Button href="/admin/builds?new=1" variant="primary" size="sm" iconStart={Plus}>
                {t("newBuild")}
              </Button>
            ) : null}
          </>
        }
      />
      {has("Catalog.ManageProducts") ? <InventoryBuilds /> : null}
      <FilterBar>
        <div className="flex items-end gap-1.5">
          <SearchBox label={t("search")} value={values.q} onChange={(q) => set({ q })} />
          <BarcodeScanButton onScan={(code) => set({ q: code })} className="mb-0.5 shrink-0" />
        </div>
        <FilterSelect label={t("filters.category")} value={values.category} onChange={(category) => set({ category })} options={[{ value: "", label: t("filters.allCategories") }, ...categoryOptions]} />
        <FilterSelect
          label={t("filters.condition")}
          value={values.condition}
          onChange={(condition) => set({ condition })}
          options={[{ value: "", label: t("filters.allConditions") }, { value: "New", label: t("filters.new") }, { value: "Used", label: t("filters.used") }]}
        />
        <FilterSelect label={t("filters.stock.label")} value={values.stock} onChange={(stock) => set({ stock })} options={triOptions("stock")} />
        <FilterSelect label={t("filters.hidden.label")} value={values.hidden} onChange={(hidden) => set({ hidden })} options={triOptions("hidden")} />
      </FilterBar>
      {has("Inventory.StockAdjust") ? (
        <div className="flex flex-wrap items-center gap-2 text-small">
          <Button variant="outline" size="sm" iconStart={Check} disabled={items.length === 0} onClick={() => setSelected(new Set(items.map((item) => item.id)))}>
            {t("bulk.selectAll")}
          </Button>
          <span aria-live="polite" className="font-semibold text-text">
            {t("bulk.picked", { count: picked.length })}
          </span>
          <Button variant="outline" size="sm" iconStart={Ban} loading={busy} disabled={picked.length === 0} onClick={() => void setHidden(true)}>
            {t("bulk.hide")}
          </Button>
          <Button variant="outline" size="sm" iconStart={Eye} loading={busy} disabled={picked.length === 0} onClick={() => void setHidden(false)}>
            {t("bulk.show")}
          </Button>
        </div>
      ) : null}
      {partnerSource?.state.status === "error" ? <PartnersFailed onRetry={partnerSource.reload} /> : null}
      <DataTable label={t("title")} columns={columns} state={tableState} onRetry={reload} rowKey={(row) => row.key} empty={t("empty")} />
      {state.status === "ready" ? (
        <Pager info={{ page: state.data.page, pageSize: state.data.pageSize, total: state.data.total }} onPage={(next) => set({ page: String(next) })} />
      ) : null}
      <p className="text-small text-text-3">{t("hiddenNote")}</p>
      <QuickEditSheet item={quickEdit} tree={tree} onClose={() => setQuickEdit(null)} onChanged={reload} />
      {stickerOpen ? <SerialStickerDialog onClose={() => setStickerOpen(false)} /> : null}
    </>
  );
}
