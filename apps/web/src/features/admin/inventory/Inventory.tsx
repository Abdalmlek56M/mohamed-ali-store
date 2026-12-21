"use client";

import { Ban, Check, Eye, ListFilter, MoreHorizontal, PackageCheck, PackagePlus, Plus, Printer, X } from "lucide-react";
import { Dialog } from "@/components/ds/Dialog";
import { IconButton } from "@/components/ds/IconButton";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { useLoad, type Load } from "@/lib/hooks/use-load";
import { fetchCategories } from "../categories/categories-api";
import { parentOptions } from "../categories/category-rules";
import { DataTable } from "../kit/DataTable";
import { FilterBar, FilterSelect, SearchBox } from "../kit/FilterBar";
import { PageHeader } from "../kit/PageHeader";
import { Pager } from "../kit/Pager";
import { ReportPrintBar } from "../kit/ReportPrintBar";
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
  const [toolsOpen, setToolsOpen] = useState(false);
  const [scan, setScan] = useState<{ code: string; revision: number } | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const toast = useToast();
  const { has } = usePermissions();
  const { values, set } = useUrlFilters(FILTERS);
  const activeFilters = [values.category, values.condition, values.stock, values.hidden].filter(Boolean).length;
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
  }), [values.q, values.category, values.condition, values.stock, values.hidden, page]), "catalog");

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

  const tools = (
    <>
      {has("Catalog.ManageProducts") ? (
        <Button href="/admin/builds?new=1" variant="outline" size="sm" iconStart={Plus}>{t("newBuild")}</Button>
      ) : null}
      <Button variant="outline" size="sm" iconStart={Printer} onClick={() => { setToolsOpen(false); setStickerOpen(true); }}>
        {t("printSticker")}
      </Button>
      <ReportPrintBar dataset="stock-items" pdfTitle={t("title")} />
    </>
  );
  return (
    <>
      <PageHeader title={t("title")} actions={(
        <>
          {has("Inventory.StockAdjust") && (
            <Button href="/admin/stock-review" variant="outline" iconStart={PackageCheck}>{t("stockReview.title")}</Button>
          )}
          {has("Purchasing.CreateOrder") ? (
            <Button href="/admin/purchases/new" variant="primary" iconStart={PackagePlus}>{t("newPurchase")}</Button>
          ) : null}
          <div className="hidden flex-wrap items-center gap-2 lg:flex">{tools}</div>
          <div className="lg:hidden">
            <IconButton icon={MoreHorizontal} variant="outline" label={t("tools")} aria-haspopup="dialog"
              className="size-11" onClick={() => setToolsOpen(true)} />
          </div>
        </>
      )} />
      <Dialog open={toolsOpen} title={t("tools")} onClose={() => setToolsOpen(false)}>
        <div className="flex flex-col gap-3">{tools}</div>
      </Dialog>
      <div className="flex flex-col gap-3 rounded-2xl bg-surface p-3 shadow-xs ring-1 ring-border/70">
        <div className="flex min-w-0 items-center gap-2">
          <SearchBox fill key={scan?.revision} label={t("search")} value={scan?.code ?? values.q}
            onChange={(q) => { setScan((current) => current && { ...current, code: q }); set({ q }); }} />
          <BarcodeScanButton onScan={(code) => {
            setScan((current) => ({ code, revision: (current?.revision ?? 0) + 1 }));
            set({ q: code });
          }} className="min-h-11 shrink-0" />
          <div className="lg:hidden">
            <IconButton icon={ListFilter} label={t("filterTools")} variant={filtersOpen || activeFilters ? "primary" : "outline"}
              aria-expanded={filtersOpen} aria-controls="stock-filters" className="size-11" count={activeFilters}
              onClick={() => setFiltersOpen((open) => !open)} />
          </div>
        </div>
        <div id="stock-filters" className={filtersOpen ? "block" : "hidden lg:block"}>
          <FilterBar>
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
        </div>
        {activeFilters > 0 && (
          <Button size="sm" variant="ghost" iconStart={X} className="self-start"
            onClick={() => set({ category: "", condition: "", stock: "", hidden: "", page: "" })}>{t("clearFilters")}</Button>
        )}
      </div>
      {has("Catalog.ManageProducts") ? <InventoryBuilds /> : null}
      {has("Inventory.StockAdjust") ? (
        <div className="flex flex-wrap items-center gap-2 text-small">
          {picked.length < items.length && <Button variant="outline" size="sm" iconStart={Check} disabled={busy}
            onClick={() => setSelected(new Set(items.map((item) => item.id)))}>
            {t("bulk.selectAll")}
          </Button>}
          {picked.length > 0 && <IconButton icon={X} label={t("clearSelection")} className="size-11" disabled={busy}
            onClick={() => setSelected(new Set())} />}
          <span aria-live="polite" className="font-semibold text-text">
            {t("bulk.picked", { count: picked.length })}
          </span>
          {picked.length > 0 && <Button variant="outline" size="sm" iconStart={Ban} loading={busy} onClick={() => void setHidden(true)}>
            {t("bulk.hide")}
          </Button>}
          {picked.length > 0 && <Button variant="outline" size="sm" iconStart={Eye} loading={busy} onClick={() => void setHidden(false)}>
            {t("bulk.show")}
          </Button>}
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
