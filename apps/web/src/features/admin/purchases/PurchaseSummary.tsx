"use client";

import { useLocale, useTranslations } from "next-intl";
import { formatDate, formatEgp } from "@/lib/format";
import { SectionCard } from "../kit/SectionCard";
import { useSubmit } from "../kit/use-submit";
import { usePermissions } from "../use-permissions";
import { PurchaseActions } from "./PurchaseActions";
import { PurchaseCommissions } from "../commissions/PurchaseCommissions";
import { SellerPaymentCard } from "./SellerPaymentCard";
import { isDraft } from "./purchase-rules";
import type { Purchase, PurchaseReceived } from "./purchases-api";

/** A restricted invoice must not round-trip through the editor with blank costs or serials. */
export function PurchaseSummary({ purchase, onUpdated, onReceived, onStale }: {
  purchase: Purchase;
  onUpdated: (value: Purchase) => void;
  onReceived: (value: PurchaseReceived) => void;
  onStale: () => void;
}) {
  const t = useTranslations("admin.purchases");
  const locale = useLocale();
  const submit = useSubmit();
  const { has } = usePermissions();
  const costs = has("Inventory.ViewCosts");
  const serials = has("Inventory.ViewSerials");
  return (
    <>
      <SectionCard title={purchase.seller.name}>
        <div className="flex flex-wrap justify-between gap-2 text-small">
          <time dateTime={purchase.purchaseDate}>{formatDate(purchase.purchaseDate, locale)}</time>
          {costs && purchase.total != null && <strong>{t(isDraft(purchase) ? "columns.total" : "batch.original")} · {formatEgp(purchase.total, locale)}</strong>}
        </div>
        {(!costs || !serials || purchase.redactedFields?.length) ? <p className="m-0 text-small text-text-2">{t("restricted")}</p> : null}
        <ul className="m-0 list-none divide-y divide-border p-0">
          {purchase.lines.map(line => (
            <li key={line.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
                <bdi className="font-semibold">{line.modelName}</bdi>
                {serials && line.serialNumber && <bdi dir="ltr" className="font-mono text-caption text-text-2">{line.serialNumber}</bdi>}
              </span>
              <span className="text-small">{t("lines.quantity")} · {line.quantity}</span>
              {line.receivedQuantity > 0 && <span className="text-small">{t("batch.received", { count: line.receivedQuantity })}</span>}
              {line.cancelledQuantity > 0 && <span className="text-small">{t("batch.cancelled", { count: line.cancelledQuantity })}</span>}
              {line.remainingQuantity > 0 && !isDraft(purchase) && <span className="text-small text-link">{t("batch.left", { count: line.remainingQuantity })}</span>}
              {costs && line.unitCost != null && <span className="text-small">{t("lines.unitCost")} · {formatEgp(line.unitCost, locale)}</span>}
            </li>
          ))}
        </ul>
        {(isDraft(purchase) || purchase.status === "PartiallyReceived") && (
          <PurchaseActions purchase={purchase} form={null} submit={submit} onValidate={() => true}
            onCreated={() => {}} onUpdated={onUpdated} onCancelled={onUpdated} onReceived={onReceived} onStale={onStale} />
        )}
      </SectionCard>
      {purchase && <PurchaseCommissions purchase={purchase}  />}
      {costs && <SellerPaymentCard purchase={purchase} onUpdated={onUpdated} onStale={onStale} />}
    </>
  );
}
