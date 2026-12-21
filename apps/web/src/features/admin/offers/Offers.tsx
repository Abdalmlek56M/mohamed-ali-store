"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { cairoToday } from "../dashboard/dashboard-rules";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { RowAction } from "../kit/RowAction";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { PageHeader } from "../kit/PageHeader";
import { useUrlFilters } from "../kit/use-url-filters";
import { EditSheet } from "../kit/EditSheet";
import { OfferStatusBadge } from "./OfferActions";
import { OfferForm } from "./OfferForm";
import { offerDiscount } from "./offer-rules";
import { fetchOffers, type Offer } from "./offers-api";
import { PlusIcon } from "@/components/ds/icons";
import { Button } from "../kit/Button";

const FILTERS = { id: "" };

/** ADM-Offers (the offers tab): the list, then the form for the selected or a new offer. */
export function Offers() {
  const t = useTranslations("admin.offers");
  const locale = useLocale();
  const { values, set } = useUrlFilters(FILTERS);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { state, reload, updateData } = useLoad(fetchOffers);
  const offers = state.status === "ready" ? state.data : [];
  const activeId = creating ? null : values.id || null;
  const selected = offers.find((offer) => offer.id === activeId) ?? null;
  const today = cairoToday(new Date());
  const rechecking = activeId !== null && reviewId === activeId;
  function recheck(id: string) {
    setReviewId(id);
    reload();
  }
  const closeSheet = () => { setReviewId(null); setCreating(false); set({ id: "" }); };

  // Reloading the entire table removes the selected row and triggers the drawer's close handler.
  function saved(offer: Offer) {
    setReviewId(null);
    updateData(rows => rows.some(row => row.id === offer.id)
      ? rows.map(row => row.id === offer.id ? offer : row)
      : [offer, ...rows]);
    if (creating || activeId !== offer.id) {
      setCreating(false);
      set({ id: offer.id });
    }
  }

  function discount(offer: Offer): string {
    const range = offerDiscount(offer.items);
    if (!range) return t("none");
    return range.min === range.max ? `${range.min}%` : `${range.min}–${range.max}%`;
  }

  const columns: Column<Offer>[] = [
    {
      key: "title",
      header: t("columns.title"),
      cell: (offer) => (
        <button type="button" aria-current={offer.id === activeId ? "true" : undefined} onClick={() => { setCreating(false); set({ id: offer.id }); }} className={`flex min-w-0 flex-col items-start gap-0.5 text-start ${offer.id === activeId ? "text-link" : ""}`}>
          <span dir="auto" className="max-w-64 truncate font-bold [unicode-bidi:isolate]">{offer.titleAr}</span>
          <span className="text-xs text-text-3">{offer.titleEn}</span>
        </button>
      )
    },
    {
      key: "target", header: t("columns.target"),
      cell: (offer) => <span className="text-sm">{offer.items.length > 0 ? t("products", { count: offer.items.length }) : t("none")}</span>
    },
    { key: "discount", header: t("columns.discount"), align: "end", cell: (offer) => <span className="whitespace-nowrap font-bold">{discount(offer)}</span> },
    {
      key: "period", header: t("columns.period"),
      cell: (offer) => <span className="whitespace-nowrap text-xs">{formatDate(offer.startsAtUtc, locale)}{offer.endsAtUtc ? ` – ${formatDate(offer.endsAtUtc, locale)}` : ""}</span>
    },
    { key: "status", header: t("columns.status"), cell: (offer) => <OfferStatusBadge status={offer.status} /> },
    actionsColumn((offer) => (
      <RowAction kind="edit" subject={offer.titleAr} current={offer.id === activeId} onClick={() => { setCreating(false); set({ id: offer.id }); }} />
    ))
  ];

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          <Button variant="primary" icon={PlusIcon} onClick={() => { setCreating(true); set({ id: "" }); }}>{t("new")}</Button>
        }
      />
      {state.status === "error" ? (
        <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={reload} />
      ) : (
        <>
          {state.status === "loading" ? <LoadingCard className="h-48" /> : (
            <DataTable label={t("title")} columns={columns} state={{ status: "ready", data: offers }} onRetry={reload} rowKey={(offer) => offer.id} empty={t("empty")} />
          )}
          <EditSheet open={creating || selected !== null || (rechecking && state.status === "loading")} title={creating ? t("newTitle") : t("editTitle")} onClose={closeSheet}>
            {rechecking && state.status === "loading" ? <LoadingCard className="h-48" /> : creating ? (
              <OfferForm key="new" offer={null} onRecheck={recheck} today={today} onSaved={saved} onStale={reload} onCancel={closeSheet} onReload={reload} />
            ) : selected ? (
              <OfferForm key={`${selected.id}-${selected.rowVersion}`} offer={selected} rechecking={rechecking} onRecheck={recheck} today={today} onSaved={saved} onStale={reload} onCancel={closeSheet} onReload={reload} />
            ) : null}
          </EditSheet>
        </>
      )}
    </>
  );
}
