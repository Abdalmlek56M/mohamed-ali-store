import { MessageCircle, ShieldCheck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Progress } from "@/components/ds/Progress";
import { ICON_STROKE } from "@/components/ds/variants";
import { batteryProgressTone, warrantyBadgeTone, warrantyStatusKey } from "@/features/account/account-labels";
import { parseCondition } from "@/lib/condition";
import { fillTemplate, NEW_TAB, whatsAppUrl } from "@/lib/contact";
import { formatDate } from "@/lib/format";
import { warrantyBattery } from "./warranty-battery";
import { daysLeftToShow } from "./warranty-query";

export interface WarrantyWhatsApp {
  number: string | null;
  template: string;
}

async function WarrantyCard({ item, whatsApp }: { item: Schemas["WarrantyPublicView"]; whatsApp: WarrantyWhatsApp }) {
  const [t, td, locale] = await Promise.all([getTranslations("account.warranties"), getTranslations("ds"), getLocale()]);
  const status = warrantyStatusKey(item.status);
  const condition = parseCondition(item.condition);
  const days = daysLeftToShow(item.status, item.daysLeft);
  const battery = warrantyBattery(item.status, item.daysLeft, item.startsAtUtc, item.endsAtUtc);
  const text = fillTemplate(whatsApp.template, { item: item.name, code: item.code }) || t("whatsAppMessage", { name: item.name, code: item.code });

  return (
    <li className="flex flex-col gap-4 rounded-md border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <ShieldCheck className="size-5 shrink-0 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <h3 dir="auto" className="truncate font-display text-h4 text-text [unicode-bidi:isolate]">
            {item.name}
          </h3>
        </div>
        {status ? <Badge tone={warrantyBadgeTone(status)}>{t(`status.${status}`)}</Badge> : null}
      </div>

      {battery ? (
        <div className="flex items-center gap-3">
          <Progress value={Math.round(battery.charge * 100)} label={t("batteryLabel")} tone={batteryProgressTone(battery.tone)} className="flex-1" />
          {days !== null ? <span className="font-price text-small font-semibold text-text">{t("daysCount", { days })}</span> : null}
        </div>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 text-small">
        {condition ? (
          <div className="flex flex-col gap-1">
            <dt className="text-text-3">{t("condition")}</dt>
            <dd>
              <Badge tone={condition === "New" ? "brand" : "neutral"}>{condition === "New" ? td("new") : td("used")}</Badge>
            </dd>
          </div>
        ) : null}
        <div className="flex flex-col gap-1">
          <dt className="text-text-3">{t("plan")}</dt>
          <dd className="font-medium text-text">{item.label}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-text-3">{t("from")}</dt>
          <dd className="font-medium text-text">{formatDate(item.startsAtUtc, locale)}</dd>
        </div>
        {item.endsAtUtc ? (
          <div className="flex flex-col gap-1">
            <dt className="text-text-3">{t("until")}</dt>
            <dd className="font-medium text-text">{formatDate(item.endsAtUtc, locale)}</dd>
          </div>
        ) : null}
      </dl>

      {whatsApp.number ? (
        <Button href={whatsAppUrl(whatsApp.number, text)} {...NEW_TAB} variant="whatsapp" size="sm" iconStart={MessageCircle} className="self-start">
          {t("problem")}
        </Button>
      ) : null}
    </li>
  );
}

/** The warranty of every item the search matched, one card each. */
export async function WarrantyResults({ items, whatsApp }: { items: Schemas["WarrantyPublicView"][]; whatsApp: WarrantyWhatsApp }) {
  return (
    <ul className={`grid gap-4 ${items.length > 1 ? "md:grid-cols-2" : ""}`}>
      {items.map((item) => (
        <WarrantyCard key={item.code} item={item} whatsApp={whatsApp} />
      ))}
    </ul>
  );
}
