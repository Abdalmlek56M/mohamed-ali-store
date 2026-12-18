"use client";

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
  const facts: { label: string; value: string }[] = [
    { label: t("facts.available"), value: String(item.availableCount) },
    { label: t("facts.days"), value: t("facts.daysValue", { count: item.daysInStock }) },
    { label: t("facts.added"), value: formatDate(item.createdAtUtc, locale) }
  ];

  const card = "flex min-w-0 flex-col gap-4 rounded-2xl bg-surface p-5 shadow-xs ring-1 ring-border/60";
  return (
    <>
      <PageHeader title={item.code} actions={back} />
      <section className={card}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 dir="auto" className="m-0 font-display text-h3 font-semibold text-text [unicode-bidi:isolate]">{item.modelName}</h2>
          <ConditionBadge condition={item.condition === "New" ? "New" : "Used"} />
          <Badge tone={item.isPublished ? "success" : "neutral"}>{item.isPublished ? t("published") : t("notPublished")}</Badge>
          {item.maxDisplayedCount != null && item.maxDisplayedCount < item.availableCount ? (
            <Badge tone="brand">{item.maxDisplayedCount} / {item.availableCount}</Badge>
          ) : null}
        </div>
        <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {facts.map((fact) => (
            <div key={fact.label} className="flex flex-col gap-0.5">
              <dt className="text-caption text-text-3">{fact.label}</dt>
              <dd className="m-0 font-price font-bold text-text">{fact.value}</dd>
            </div>
          ))}
        </dl>
        <StockItemActions item={item} onChanged={refresh} />
      </section>
      <section className={card}>
        <StockUnits item={item} partners={partners} canAssign={has("Finance.ManagePartnerAgreements")} canEditStockValue={canEdit && has("Inventory.ViewCosts")} canEditSerial={canEdit} showCosts={has("Inventory.ViewCosts")} onChanged={refresh} onStale={stale} />
      </section>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <section className={card}>
            <StockItemForm
              key={item.rowVersion} item={item} tree={tree} brands={brands} warrantyLabels={warrantyLabels} canEdit={canEdit} showCosts={has("Inventory.ViewCosts")}
              onSaved={setFresh}
              onStale={stale}
            />
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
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
