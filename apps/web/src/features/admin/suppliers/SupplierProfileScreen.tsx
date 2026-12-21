"use client";

import { ArrowLeft, Building2, CreditCard, MapPin, Pencil, Phone, Plus, Receipt, Undo2, Wallet } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Dialog } from "@/components/ds/Dialog";
import { StatCard } from "@/components/ds/StatCard";
import { ICON_STROKE } from "@/components/ds/variants";
import { Link, useRouter } from "@/i18n/navigation";
import { formatDate, formatEgp, joinValues } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { SupplierReturnDialog } from "../aftersales/SupplierReturnDialog";
import { fetchShippingRates } from "../customers/customers-api";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { PageHeader } from "../kit/PageHeader";
import { RowAction } from "../kit/RowAction";
import { SectionCard } from "../kit/SectionCard";
import { PurchaseStatusBadge } from "../purchases/PurchaseStatusBadge";
import { SellerFormCard } from "../purchases/SellerFormCard";
import type { PurchaseListItem } from "../purchases/purchases-api";
import { usePermissions } from "../use-permissions";
import { supplierKindKey } from "./supplier-rules";
import { SupplierCreditDialog } from "../purchases/SupplierCreditDialog";
import { SupplierPerson } from "./SupplierPerson";
import { SupplierReturnHistory } from "./SupplierReturnHistory";
import { fetchSupplierProfile } from "./suppliers-api";

/** Full profile for a single supplier: contact info, financial summary KPIs, edit dialog, and full purchase history. */
export function SupplierProfileScreen({ id }: { id: string }) {
  const t = useTranslations("admin.suppliers");
  const tSeller = useTranslations("admin.purchases.seller");
  const tPurchases = useTranslations("admin.purchases");
  const locale = useLocale();
  const router = useRouter();
  const { has } = usePermissions();
  const seeCosts = has("Inventory.ViewCosts");
  const credit = useTranslations("admin.purchases.credit");
  const [creditOpen, setCreditOpen] = useState(false);
  const [history, setHistory] = useState<"purchases" | "returns">("purchases");
  const canManage = has("Purchasing.ManageSuppliers");
  const canCreatePurchase = has("Purchasing.CreateOrder");
  const canCreateReturn = has("Purchasing.ReceiveGoods") && (has("Finance.VerifyPayment") || has("Purchasing.PostBill"));

  const [editing, setEditing] = useState(false);
  const [returning, setReturning] = useState(false);

  const { state, reload } = useLoad(useCallback(() => fetchSupplierProfile(id), [id]));
  const rates = useLoad(useCallback(async () => {
    if (!canManage || !editing) return [];
    const response = await fetchShippingRates();
    return response.governorates ?? [];
  }, [canManage, editing]));
  const governorates = rates.state.status === "ready" ? rates.state.data : [];

  if (state.status === "loading") return <LoadingCard className="h-64" label={t("loading")} />;
  if (state.status === "error") return <ErrorPanel message={tPurchases("failed")} retryLabel={tPurchases("retry")} onRetry={reload} />;

  const profile = state.data;
  const { seller } = profile;
  const kind = supplierKindKey(seller.kind);
  const location = joinValues([seller.governorate, seller.area], locale);

  const columns: Column<PurchaseListItem>[] = [
    {
      key: "code",
      header: tPurchases("columns.code"),
      cell: (purchase) => (
        <Link
          href={`/admin/purchases/${purchase.id}`}
          onClick={(event) => event.stopPropagation()}
          dir="ltr"
          className="font-mono text-small font-semibold text-text hover:text-link"
        >
          {purchase.code}
        </Link>
      )
    },
    {
      key: "date",
      header: tPurchases("columns.date"),
      cell: (purchase) => (
        <span dir="ltr" className="whitespace-nowrap font-price text-small text-text-2">
          {formatDate(`${purchase.purchaseDate}T12:00:00Z`, locale)}
        </span>
      )
    },
    {
      key: "status",
      header: tPurchases("columns.status"),
      cell: (purchase) => <PurchaseStatusBadge status={purchase.status} />
    },
    {
      key: "lines",
      header: tPurchases("columns.lines"),
      align: "end",
      cell: (purchase) => <span dir="ltr" className="font-price text-text-2">{purchase.lineCount}</span>
    },
    {
      key: "total",
      header: tPurchases("columns.total"),
      align: "end",
      cell: (purchase) => <span dir="ltr" className="whitespace-nowrap font-price font-bold text-text">{purchase.total == null ? "—" : formatEgp(purchase.total, locale)}</span>
    },
    {
      key: "remaining",
      header: tPurchases("columns.remaining"),
      align: "end",
      cell: (purchase) =>
        purchase.remaining == null ? null : purchase.remaining > 0 ? (
          <Badge tone="warning">
            <span dir="ltr" className="font-price font-bold">{formatEgp(purchase.remaining, locale)}</span>
          </Badge>
        ) : (
          <span dir="ltr" className="font-price text-text-3">{formatEgp(0, locale)}</span>
        )
    },
    actionsColumn((purchase) => (
      <RowAction kind="view" subject={purchase.code} onClick={() => router.push(`/admin/purchases/${purchase.id}`)} />
    ))
  ];

  return (
    <>
      <div className="mb-1">
        <Button href="/admin/suppliers" variant="ghost" size="sm" iconStart={ArrowLeft}>
          {t("backToList")}
        </Button>
      </div>

      <PageHeader
        title={seller.name}
        actions={
          <div className="flex flex-wrap gap-2">
            {canCreateReturn ? (
              <Button variant="outline" size="md" iconStart={Undo2} onClick={() => setReturning(true)}>
                {t("returnToSupplier")}
              </Button>
            ) : null}
            {canManage ? (
              <Button variant="outline" size="md" iconStart={Pencil} onClick={() => setEditing(true)}>
                {t("edit")}
              </Button>
            ) : null}
            {canCreatePurchase ? (
              <Button href="/admin/purchases/new" variant="primary" size="md" iconStart={Plus}>
                {t("newPurchase")}
              </Button>
            ) : null}
          </div>
        }
      />

      <div className={seeCosts ? "grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4" : "grid gap-3"}>
        <StatCard compactMobile label={t("profileStats.purchases")} value={String(profile.purchaseCount)} icon={Receipt} />
        {seeCosts && <>
        <StatCard compactMobile label={t("profileStats.totalPurchased")} value={profile.totalPurchased == null ? "—" : formatEgp(profile.totalPurchased, locale)} icon={Building2} />
        <StatCard compactMobile label={t("profileStats.totalPaid")} value={profile.totalPaid == null ? "—" : formatEgp(profile.totalPaid, locale)} icon={CreditCard} />
        <StatCard compactMobile label={t("profileStats.totalOwed")} value={profile.totalOwed == null ? "—" : formatEgp(profile.totalOwed, locale)} icon={Wallet} />
        </>}
      </div>

      {seeCosts && profile.availableCredit != null && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-small">
          <div>{credit("title")} · {credit("available")} <bdi className="font-price font-semibold">{formatEgp(profile.availableCredit, locale)}</bdi></div>
          <Button variant="outline" size="sm" iconStart={Wallet} onClick={() => setCreditOpen(true)}>{credit("history")}</Button>
          {creditOpen && <SupplierCreditDialog sellerId={seller.id} onClose={() => setCreditOpen(false)} />}
        </div>
      )}

      <SectionCard title={t("detailsTitle")}>
        <dl className="m-0 grid gap-4 text-small sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-caption text-text-3">{tSeller("kind")}</dt>
            <dd className="m-0 mt-1">
              {kind ? <Badge tone="brand">{tSeller(`kinds.${kind}`)}</Badge> : seller.kind}
            </dd>
          </div>
          <div>
            <dt className="text-caption text-text-3">{tSeller("phone")}</dt>
            <dd className="m-0 mt-1 flex items-center gap-1.5 font-price font-semibold text-text">
              <Phone className="size-4 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span dir="ltr">{seller.phone}</span>
            </dd>
          </div>
          {location ? (
            <div>
              <dt className="text-caption text-text-3">{t("location")}</dt>
              <dd className="m-0 mt-1 flex items-center gap-1.5 text-text">
                <MapPin className="size-4 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{location}</span>
              </dd>
            </div>
          ) : null}
          {seller.nationalId ? (
            <div>
              <dt className="text-caption text-text-3">{tSeller("nationalId")}</dt>
              <dd dir="ltr" className="m-0 mt-1 font-mono text-text">{seller.nationalId}</dd>
            </div>
          ) : null}
          {seller.notes ? (
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-caption text-text-3">{tSeller("notes")}</dt>
              <dd className="m-0 mt-1 whitespace-pre-wrap text-text-2">{seller.notes}</dd>
            </div>
          ) : null}
        </dl>
        {canManage && <SupplierPerson key={seller.id + "-" + seller.rowVersion} seller={seller} onChanged={reload} />}
      </SectionCard>

      <SectionCard title={t("activity")}>
        <div role="group" aria-label={t("activity")} className="flex w-full gap-1 rounded-2xl bg-surface-2 p-1 sm:w-fit">
          {(["purchases", "returns"] as const).map(key => (
            <Button key={key} size="sm" className="min-h-11 flex-1 sm:flex-initial"
              variant={history === key ? "primary" : "ghost"} iconStart={key === "returns" ? Undo2 : Receipt}
              aria-pressed={history === key} onClick={() => setHistory(key)}>
              {t(`activityTabs.${key}`)}
            </Button>
          ))}
        </div>
        {history === "returns" ? <SupplierReturnHistory key={seller.id} sellerId={seller.id} /> : (
        <DataTable
          label={t("historyTitle")}
          columns={seeCosts ? columns : columns.filter(column => !["total", "remaining"].includes(column.key))}
          state={{ status: "ready", data: profile.purchases }}
          onRetry={reload}
          rowKey={(item) => item.id}
          empty={t("emptyPurchases")}
          onRowClick={(item) => router.push(`/admin/purchases/${item.id}`)}
        />
        )}
      </SectionCard>

      {canManage && editing && <Dialog open onClose={() => setEditing(false)} title={tSeller("editTitle")} size="lg">
        <SellerFormCard
          seller={seller}
          phone={seller.phone}
          governorates={governorates}
          onSaved={() => {
            setEditing(false);
            reload();
          }}
          onStale={() => reload()}
          onCancel={() => setEditing(false)}
        />
      </Dialog>}

      {returning ? (
        <SupplierReturnDialog
          defaultSellerId={seller.id}
          onClose={() => setReturning(false)}
          onDone={() => { setHistory("returns"); reload(); }}
        />
      ) : null}
    </>
  );
}
