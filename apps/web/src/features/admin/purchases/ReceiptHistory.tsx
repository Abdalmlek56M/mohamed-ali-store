import { useLocale, useTranslations } from "next-intl";
import { formatDateTime, formatEgp } from "@/lib/format";
import { usePermissions } from "../use-permissions";
import type { Purchase } from "./purchases-api";

export function ReceiptHistory({ purchase }: { purchase: Purchase }) {
  const t = useTranslations("admin.purchases.batch");
  const locale = useLocale();
  const { has } = usePermissions();
  const batches = purchase.receiptBatches;
  if (!batches?.length) return null;
  const costs = has("Inventory.ViewCosts");
  const names = new Map(purchase.lines.map(line => [line.id, line.modelName]));
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl bg-surface p-4 shadow-xs ring-1 ring-border/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-body font-bold">{t("history")} · {batches.length}</h2>
        {costs && purchase.receivedTotal != null && (
          <span className="text-small">{t("receivedTotal")} · <bdi className="font-price font-semibold">{formatEgp(purchase.receivedTotal, locale)}</bdi></span>
        )}
        {costs && purchase.cancelledTotal != null && purchase.cancelledTotal > 0 && (
          <span className="text-small">{t("cancelledTotal")} · <bdi>{formatEgp(purchase.cancelledTotal, locale)}</bdi></span>
        )}
      </div>
      {batches.map(batch => (
        <details key={batch.id} className="rounded-xl bg-surface-2 px-3 text-small">
          <summary className="cursor-pointer py-3 font-semibold">
            {t("number", { number: batch.batchNumber })} · {t("received", { count: batch.totalQuantity })}
            <time className="ms-2 inline-block text-caption font-normal text-text-2" dateTime={batch.receivedAtUtc}>{formatDateTime(batch.receivedAtUtc, locale)}</time>
          </summary>
          {batch.lines.map(line => (
            <div className="flex min-w-0 flex-wrap justify-between gap-2 border-t border-border py-2 [overflow-wrap:anywhere]" key={line.id}>
              <bdi>{names.get(line.purchaseLineId)} × {line.quantity}</bdi>
              {costs && line.lineTotal != null && <bdi className="font-price">{formatEgp(line.lineTotal, locale)}</bdi>}
              {has("Inventory.ViewSerials") && line.serialNumbers?.length > 0 && (
                <bdi dir="ltr" className="w-full font-mono text-caption">{line.serialNumbers.join(" · ")}</bdi>
              )}
            </div>
          ))}
        </details>
      ))}
    </section>
  );
}
