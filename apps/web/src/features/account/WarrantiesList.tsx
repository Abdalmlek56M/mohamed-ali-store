"use client";

import { FileText, MessageCircle, ShieldCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Progress } from "@/components/ds/Progress";
import { OrderFact, OrderFacts } from "@/features/tracking/OrderSection";
import { warrantyBattery } from "@/features/warranty/warranty-battery";
import { parseCondition } from "@/lib/condition";
import { fillTemplate, NEW_TAB, whatsAppUrl } from "@/lib/contact";
import { formatDate } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchInvoices, fetchWarranties } from "./account-api";
import { batteryProgressTone, invoiceTokenFor, warrantyBadgeTone, warrantyStatusKey } from "./account-labels";
import type { AccountContact } from "./account-page";
import { LoadBoundary, ListEmpty } from "./LoadBoundary";
import { PageHeader } from "./PageHeader";

type Warranty = Schemas["WarrantyAccountView"];
type WhatsApp = Pick<AccountContact, "number" | "warrantyTemplate">;

/** The warranties, plus the invoices they can link to (a failed invoice list only drops the links). */
async function loadWarranties() {
  const [warranties, invoices] = await Promise.all([fetchWarranties(), fetchInvoices().catch(() => [])]);
  return { warranties, invoices };
}

function WarrantyCard({ warranty, invoiceToken, whatsApp }: { warranty: Warranty; invoiceToken: string | null; whatsApp: WhatsApp }) {
  const t = useTranslations("account.warranties");
  const td = useTranslations("ds");
  const locale = useLocale();
  const status = warrantyStatusKey(warranty.status);
  const condition = parseCondition(warranty.condition);
  const battery = warrantyBattery(warranty.status, warranty.daysLeft, warranty.startsAtUtc, warranty.endsAtUtc);
  const text = fillTemplate(whatsApp.warrantyTemplate, { item: warranty.name, code: warranty.code, order: warranty.orderReference })
    || t("whatsAppMessage", { name: warranty.name, code: warranty.code });

  return (
    <li className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h3 dir="auto" className="min-w-0 font-display text-h4 text-text [unicode-bidi:isolate]">{warranty.name}</h3>
        <span className="flex items-center gap-2">
          {condition ? <Badge tone={condition === "New" ? "brand" : "neutral"}>{condition === "New" ? td("new") : td("used")}</Badge> : null}
          {status ? <Badge tone={warrantyBadgeTone(status)}>{t(`status.${status}`)}</Badge> : null}
        </span>
      </div>
      {battery ? (
        <div className="flex flex-col gap-1.5">
          <Progress value={battery.charge * 100} label={t("batteryLabel")} tone={batteryProgressTone(battery.tone)} />
          {status === "Active" && warranty.daysLeft !== null ? <p className="text-small text-text-2">{t("daysCount", { days: warranty.daysLeft })}</p> : null}
        </div>
      ) : null}
      <OrderFacts>
        <OrderFact label={t("plan")}>{warranty.label}</OrderFact>
        <OrderFact label={t("from")}>{formatDate(warranty.startsAtUtc, locale)}</OrderFact>
        {warranty.endsAtUtc ? <OrderFact label={t("until")}>{formatDate(warranty.endsAtUtc, locale)}</OrderFact> : null}
      </OrderFacts>
      {invoiceToken || whatsApp.number ? (
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          {invoiceToken ? <Button href={`/i/${invoiceToken}`} variant="outline" size="sm" iconStart={FileText}>{t("invoice")}</Button> : null}
          {whatsApp.number ? (
            <Button href={whatsAppUrl(whatsApp.number, text)} {...NEW_TAB} variant="whatsapp" size="sm" iconStart={MessageCircle}>{t("problem")}</Button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** "Warranties": every warranty on the account with its status, days left, invoice and a WhatsApp link for problems. Hidden for customers while `warrantyEnabled` is off. */
export function WarrantiesList({ whatsApp }: { whatsApp: WhatsApp }) {
  const t = useTranslations("account.warranties");
  const { state, reload } = useLoad(loadWarranties);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("title")} />
      <LoadBoundary state={state} reload={reload}>
        {({ warranties, invoices }) =>
          warranties.length === 0 ? (
            <ListEmpty icon={ShieldCheck} message={t("empty")} />
          ) : (
            <ul className="grid gap-3 xl:grid-cols-2">
              {warranties.map((warranty) => (
                <WarrantyCard key={warranty.code} warranty={warranty} invoiceToken={invoiceTokenFor(warranty, invoices)} whatsApp={whatsApp} />
              ))}
            </ul>
          )
        }
      </LoadBoundary>
    </div>
  );
}
