import { Calendar, Clock, MessageCircle, ShieldAlert, ShieldCheck, ShieldOff } from "lucide-react";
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
  const percent = battery ? Math.round(battery.charge * 100) : null;
  const text = fillTemplate(whatsApp.template, { item: item.name, code: item.code }) || t("whatsAppMessage", { name: item.name, code: item.code });

  const StatusIcon = status === "Active" ? ShieldCheck : status === "Expired" ? ShieldOff : ShieldAlert;
  const bannerTone =
    battery?.tone === "good"
      ? "border-success/25 bg-success-soft/45"
      : battery?.tone === "warn"
        ? "border-warning/30 bg-warning-soft/50"
        : "border-danger/25 bg-danger-soft/45";
  const heroColor =
    battery?.tone === "good"
      ? "text-success-text"
      : battery?.tone === "warn"
        ? "text-warning-text"
        : "text-danger-text";

  return (
    <li className="flex flex-col gap-4 overflow-hidden rounded-md border border-border bg-surface p-5 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`inline-flex size-10 shrink-0 items-center justify-center rounded-sm ${
              status === "Active" ? "bg-primary-soft text-link" : "bg-surface-2 text-text-3"
            }`}
          >
            <StatusIcon className="size-5" strokeWidth={ICON_STROKE} />
          </span>
          <div className="min-w-0">
            <h3 dir="auto" className="truncate font-display text-h4 font-bold text-text [unicode-bidi:isolate]">
              {item.name}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {condition ? (
                <Badge tone={condition === "New" ? "brand" : "neutral"}>{condition === "New" ? td("new") : td("used")}</Badge>
              ) : null}
              <span className="text-caption font-medium text-text-3">{item.label}</span>
            </div>
          </div>
        </div>
        {status ? <Badge tone={warrantyBadgeTone(status)}>{t(`status.${status}`)}</Badge> : null}
      </div>

      {battery ? (
        <div className={`flex flex-col gap-2.5 rounded-sm border p-3.5 ${bannerTone}`}>
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <Clock className={`size-4 shrink-0 ${heroColor}`} strokeWidth={ICON_STROKE} aria-hidden="true" />
              {days !== null ? (
                <span className={`font-price text-h3 font-bold tabular-nums ${heroColor}`}>
                  {t("daysCount", { days })}
                </span>
              ) : (
                <span className={`text-small font-bold ${heroColor}`}>
                  {status ? t(`status.${status}`) : item.status}
                </span>
              )}
            </div>
            {percent !== null ? (
              <span dir="ltr" className={`font-price text-small font-bold tabular-nums ${heroColor}`}>
                {percent}%
              </span>
            ) : null}
          </div>
          <Progress value={percent ?? 0} label={t("batteryLabel")} tone={batteryProgressTone(battery.tone)} />
        </div>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 rounded-sm border border-border bg-surface-2 p-3 text-small">
        <div className="flex flex-col gap-0.5">
          <dt className="inline-flex items-center gap-1 text-caption text-text-3">
            <Calendar className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span>{t("from")}</span>
          </dt>
          <dd className="m-0 font-price font-semibold tabular-nums text-text">{formatDate(item.startsAtUtc, locale)}</dd>
        </div>
        {item.endsAtUtc ? (
          <div className="flex flex-col gap-0.5">
            <dt className="inline-flex items-center gap-1 text-caption text-text-3">
              <Calendar className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>{t("until")}</span>
            </dt>
            <dd className="m-0 font-price font-semibold tabular-nums text-text">{formatDate(item.endsAtUtc, locale)}</dd>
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

/** The warranty of every item the search matched, one interactive status card each. */
export async function WarrantyResults({ items, whatsApp }: { items: Schemas["WarrantyPublicView"][]; whatsApp: WarrantyWhatsApp }) {
  return (
    <ul className={`grid gap-4 ${items.length > 1 ? "md:grid-cols-2" : ""}`}>
      {items.map((item) => (
        <WarrantyCard key={item.code} item={item} whatsApp={whatsApp} />
      ))}
    </ul>
  );
}
