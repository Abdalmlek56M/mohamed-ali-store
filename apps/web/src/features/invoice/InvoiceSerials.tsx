import { getTranslations } from "next-intl/server";
import { warrantyStatusKey } from "@/features/account/account-labels";
import type { UnitFacts } from "./invoice-lines";

/** Keep a serial next to its unit, including empty positions on older invoices. */
export async function InvoiceSerials({ facts }: { facts: UnitFacts }) {
  const t = await getTranslations("invoice");
  const statusLabel = await getTranslations("account.warranties.status");
  const mixed = new Set(facts.unitWarrantyStatuses).size > 1;
  return (
    <span className="flex min-w-0 flex-col gap-0.5 text-xs text-text-2">
      {facts.serials.map((serial, index) => {
        const status = mixed ? warrantyStatusKey(facts.unitWarrantyStatuses[index] ?? "") : null;
        return (
        <span key={index} data-unit-serial className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 break-inside-avoid">
          <span>{facts.serials.length > 1 ? t("serialAt", { index: index + 1 }) : t("serialLabel")}</span>
          {serial ? <bdi dir="ltr" className="min-w-0 font-mono font-semibold text-text [overflow-wrap:anywhere]">{serial}</bdi>
            : <span>{t(facts.redacted[index] ? "hiddenSerial" : "missingSerial")}</span>}
          {status ? <strong>{statusLabel(status)}</strong> : null}
        </span>
        );
      })}
    </span>
  );
}
