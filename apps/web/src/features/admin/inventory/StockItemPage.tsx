"use client";

import { Boxes, CalendarDays, Clock3, Images, Layers, SlidersHorizontal } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { ConditionBadge } from "@/components/ds/ConditionBadge";
import { ArrowBackIcon } from "@/components/ds/icons";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchBrands } from "../brands/brands-api";
import { fetchCategories } from "../categories/categories-api";
import { buttonClass, buttonIconSize } from "../kit/Button";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { PageHeader } from "../kit/PageHeader";
import { PhotoGallery } from "../stock/PhotoGallery";
import { usePartners } from "../stock/use-partners";
import { usePermissions } from "../use-permissions";
import { StockItemActions } from "./StockItemActions";
import { StockItemForm } from "./StockItemForm";
import { StockItemHistory } from "./StockItemHistory";
import { StockUnits } from "./StockUnits";
import { deleteStockPhoto, fetchStockItem, fetchWarrantyLabels, reorderStockPhotos, updateStockPhotoMeta, uploadStockPhoto } from "./inventory-api";
import type { StockItem } from "./inventory-api";

/** `/admin/inventory/[id]`: one stock item's control page: actions, details form, photos, units and change history. */
export function StockItemPage({ id }: { id: string }) {
  const t = useTranslations("admin.inventory.detail");
  const nav = useTranslations("admin.inventory.units");
  const locale = useLocale();
  const { has } = usePermissions();
  const partners = usePartners(has("Finance.ViewReports"));
  const canReadWarranties = has("System.StoreSettings");
  const load = useCallback(async () => {
    const [item, tree, brands, warrantyLabels] = await Promise.all([
      fetchStockItem(id),
      fetchCategories().catch(() => []),
      fetchBrands().catch(() => []),
      canReadWarranties ? fetchWarrantyLabels().catch(() => null) : Promise.resolve(null)
    ]);
    return { item, tree, brands, warrantyLabels };
  }, [id, canReadWarranties]);
  const { state, reload } = useLoad(load);
  // The item as the last save or photo change returned it; a 409 drops it and reads the item again.
  const [fresh, setFresh] = useState<StockItem | null>(null);

  const back = <Link href="/admin/inventory" className={buttonClass()}><ArrowBackIcon size={buttonIconSize()} />{t("back")}</Link>;
  if (state.status === "loading") {
    return (
      <>
        <PageHeader title={t("pageTitle")} actions={back} />
        <LoadingCard className="h-64" label={t("loading")} />
      </>
    );
  }
  if (state.status === "error") {
    return (
      <>
        <PageHeader title={t("pageTitle")} actions={back} />
        <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={reload} />
      </>
    );
  }

  const { tree, brands, warrantyLabels } = state.data;
  const item = fresh ?? state.data.item;
  const canEdit = has("Inventory.StockAdjust");
  const refresh = async () => setFresh(await fetchStockItem(id));
  const stale = () => {
    setFresh(null);
    reload();
  };
  const facts = [
    { icon: Boxes, label: t("facts.available"), value: String(item.availableCount) },
    { icon: Clock3, label: t("facts.days"), value: t("facts.daysValue", { count: item.daysInStock }) },
    { icon: CalendarDays, label: t("facts.added"), value: formatDate(item.createdAtUtc, locale) }
  ];

  const card = "flex min-w-0 flex-col gap-4 rounded-2xl bg-surface p-3.5 shadow-xs ring-1 ring-border/70 sm:p-5";
  return (
    <>
      <section className={card}>
        <div className="flex items-start gap-2.5">
          <Link href="/admin/inventory" aria-label={t("back")} title={t("back")} className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-link focus-visible:outline-2 focus-visible:outline-focus">
            <ArrowBackIcon size={20} />
          </Link>
          <div className="min-w-0 flex-1">
            <bdi dir="ltr" className="font-mono text-caption font-semibold text-link">{item.code}</bdi>
            <h1 className="m-0 text-start font-display text-h2 font-bold text-text [overflow-wrap:anywhere]"><bdi>{item.modelName}</bdi></h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ConditionBadge condition={item.condition === "New" ? "New" : "Used"} />
          <Badge tone={item.isPublished ? "success" : "neutral"}>{item.isPublished ? t("published") : t("notPublished")}</Badge>
          {item.maxDisplayedCount != null && item.maxDisplayedCount < item.availableCount ? (
            <Badge tone="brand">{item.maxDisplayedCount} / {item.availableCount}</Badge>
          ) : null}
        </div>
        <dl className="m-0 grid grid-cols-[0.85fr_1.1fr_1.3fr] gap-1.5 sm:grid-cols-3 sm:gap-3">
          {facts.map(({ label, value, icon: Icon }, index) => (
            <div key={label} className={`flex flex-col justify-between gap-2 rounded-xl p-2.5 sm:p-3 ${index === 0 ? "bg-primary-soft" : "bg-surface-2"}`}>
              <dt className="flex flex-col gap-1 text-caption text-text-2 sm:flex-row sm:items-center"><Icon size={16} aria-hidden className="text-link" />{label}</dt>
              <dd className="m-0 text-small font-bold tabular-nums text-text">{value}</dd>
            </div>
          ))}
        </dl>
        <StockItemActions item={item} onChanged={refresh} />
      </section>
      <nav aria-label={nav("sections")} className="flex flex-wrap items-center gap-1 rounded-2xl bg-surface p-1 shadow-xs ring-1 ring-border/70">
        {[
          { target: "units", icon: Layers, label: nav("showUnits") },
          { target: "details", icon: SlidersHorizontal, label: nav("details") },
          { target: "photos", icon: Images, label: nav("photos") }
        ].map(({ target, icon: Icon, label }) => (
          <a key={target} href={`#stock-${target}`}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-small font-semibold text-text-2 transition-colors hover:bg-primary-soft hover:text-link focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none">
            <Icon size={17} className="shrink-0 text-link" aria-hidden />{label}
          </a>
        ))}
      </nav>
      <section id="stock-units" tabIndex={-1} className={`${card} scroll-mt-24`}>
        <StockUnits item={item} partners={partners} canAssign={has("Finance.ManagePartnerAgreements")} canEditStockValue={canEdit && has("Inventory.ViewCosts")} canEditSerial={canEdit} showCosts={has("Inventory.ViewCosts")} onChanged={refresh} onStale={stale} />
      </section>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <section id="stock-details" tabIndex={-1} className={`${card} scroll-mt-24`}>
            <StockItemForm
              key={item.rowVersion} item={item} tree={tree} brands={brands} warrantyLabels={warrantyLabels} canEdit={canEdit} showCosts={has("Inventory.ViewCosts")}
              onSaved={setFresh}
              onStale={stale}
            />
          </section>
        </div>
        <div id="stock-photos" tabIndex={-1} className="flex min-w-0 scroll-mt-24 flex-col gap-5">
          <PhotoGallery
            photos={item.photos}
            name={item.modelName}
            canManage={canEdit}
            isUsedItem={item.condition === "Used"}
            minPhotos={3}
            onChanged={refresh}
            upload={(file, opts) => uploadStockPhoto(item.id, file, opts)}
            remove={(storageKey) => deleteStockPhoto(item.id, storageKey)}
            reorder={(keys) => reorderStockPhotos(item.id, keys)}
            updateMeta={(storageKey, meta) => updateStockPhotoMeta(item.id, storageKey, meta)}
          />
          {has("System.ViewAuditLogs") ? <StockItemHistory key={item.rowVersion} itemId={item.id} /> : null}
        </div>
      </div>
    </>
  );
}
