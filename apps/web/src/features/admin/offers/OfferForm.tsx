"use client";

import { Clock } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDateTime, formatEgp, listSeparator } from "@/lib/format";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { DateField } from "../kit/DateField";
import { TextField } from "@/components/ui/TextField";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { OfferActions } from "./OfferActions";
import { OfferItems } from "./OfferItems";
import { createOffer, publishOffer, updateOffer, type Offer, type OfferAssembly, type OfferStockItem, type ProductSummary } from "./offers-api";
import { addHoursToCairo, cairoNowParts, emptyOfferForm, endsBeforeStart, offerForm, offerValid, toOfferInput, type OfferForm as Form } from "./offer-rules";
import { isConflict } from "@/lib/api/conflict";
import { SaveIcon, UploadIcon } from "@/components/ui/icons";
import { Button } from "../kit/Button";

const DURATION_PRESETS = [6, 12, 24, 48, 72, 168] as const;

function Summary({ offer }: { offer: Offer }) {
  const t = useTranslations("admin.offers");
  const locale = useLocale();
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="m-0 text-xs font-bold text-error-text">{t("cancelledNote")}</p>
      <dl className="m-0 grid gap-2 sm:grid-cols-2">
        <div><dt className="text-xs text-ink-muted">{t("fields.titleAr")}</dt><dd className="m-0 font-bold">{offer.titleAr}</dd></div>
        <div><dt className="text-xs text-ink-muted">{t("fields.titleEn")}</dt><dd className="m-0 font-bold">{offer.titleEn}</dd></div>
        <div><dt className="text-xs text-ink-muted">{t("columns.period")}</dt><dd className="m-0">{formatDateTime(offer.startsAtUtc, locale)}{offer.endsAtUtc ? ` – ${formatDateTime(offer.endsAtUtc, locale)}` : ""}</dd></div>
        <div><dt className="text-xs text-ink-muted">{t("fields.priority")}</dt><dd className="m-0">{offer.priority}</dd></div>
      </dl>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {offer.items.map((item) => (
          <li key={item.productId} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-1.5 last:border-b-0">
            <span dir="auto" className="font-bold [unicode-bidi:isolate]">{item.productName}</span>
            <span className="text-xs"><s className="text-ink-muted">{formatEgp(item.basePrice, locale)}</s>{listSeparator(locale)}<b>{formatEgp(item.offerPrice, locale)}</b></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The offer form: bilingual card, hour-precision Cairo start/end scheduling with quick duration presets, priority, and multi-kind items (Stock Items, Ready Builds, Products). */
export function OfferForm({ offer, products, stockItems = [], assemblies = [], today, onSaved, onStale, onCancel, onReload }: {
  offer: Offer | null;
  products: readonly ProductSummary[];
  stockItems?: readonly OfferStockItem[];
  assemblies?: readonly OfferAssembly[];
  today: string;
  onSaved: (offer: Offer) => void;
  onStale: () => void;
  onCancel: () => void;
  onReload: () => void;
}) {
  const t = useTranslations("admin.offers");
  const kit = useTranslations("admin.kit");
  const locale = useLocale();
  const isAr = locale === "ar";
  const submit = useSubmit();
  const [form, setForm] = useState<Form>(() => offer ? offerForm(offer) : emptyOfferForm(today));
  const set = (patch: Partial<Form>) => setForm((current) => ({ ...current, ...patch }));
  const editable = offer?.status !== "Cancelled";

  function applyDurationHours(hours: number) {
    const start = !offer && (!form.startTime || form.startTime === "00:00")
      ? cairoNowParts()
      : { date: form.startDate || today, time: form.startTime || "00:00" };
    const end = addHoursToCairo(start.date, start.time, hours);
    if (end) set({ startDate: start.date, startTime: start.time, endDate: end.endDate, endTime: end.endTime });
  }

  async function save(andPublish = false) {
    if (!offerValid(form)) return;
    await submit.run(async () => {
      try {
        const input = toOfferInput(form);
        let saved = offer ? await updateOffer(offer.id, { ...input, rowVersion: offer.rowVersion }) : await createOffer(input);
        if (andPublish && saved.status === "Draft") {
          saved = await publishOffer(saved.id, saved.rowVersion);
        }
        onSaved(saved);
      } catch (error) {
        if (isConflict(error)) onStale();
        throw error;
      }
    }, andPublish ? t("actions.published") : t("saved"));
  }

  return (
    <div className="flex flex-col gap-4">
      {offer ? <OfferActions offer={offer} onSaved={onSaved} onStale={onStale} /> : null}
      {!editable && offer ? <Summary offer={offer} /> : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={t("fields.titleAr")} name="titleAr" dir="rtl" value={form.titleAr} onChange={(titleAr) => set({ titleAr })} error={submit.errors.fields.titleAr} required />
            <TextField label={t("fields.titleEn")} name="titleEn" value={form.titleEn} onChange={(titleEn) => set({ titleEn })} ltr error={submit.errors.fields.titleEn} required />
            <TextAreaField label={t("fields.descriptionAr")} name="descriptionAr" dir="rtl" value={form.descriptionAr} onChange={(descriptionAr) => set({ descriptionAr })} rows={2} error={submit.errors.fields.descriptionAr} />
            <TextAreaField label={t("fields.descriptionEn")} name="descriptionEn" dir="ltr" value={form.descriptionEn} onChange={(descriptionEn) => set({ descriptionEn })} rows={2} error={submit.errors.fields.descriptionEn} />
          </div>

          {/* Schedule: Date + Exact Hour/Minute + Flash Sale Presets */}
          <fieldset className="m-0 flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-3">
            <legend className="inline-flex items-center gap-1.5 px-1.5 text-small font-bold text-text">
              <Clock className="size-3.5 text-link" aria-hidden="true" />
              <span>{isAr ? "جدولة العرض (تاريخ وساعة بتوقيت القاهرة)" : "Offer Schedule (Cairo Date & Time)"}</span>
            </legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <DateField label={t("fields.startDate")} name="startDate" value={form.startDate} onChange={(startDate) => set({ startDate })} error={submit.errors.fields.startsAtUtc} required />
              <TextField label={isAr ? "ساعة البدء" : "Start time"} name="startTime" type="time" ltr value={form.startTime ?? "00:00"} onChange={(startTime) => set({ startTime })} />
              <DateField label={t("fields.endDate")} name="endDate" value={form.endDate} onChange={(endDate) => set({ endDate })} error={submit.errors.fields.endsAtUtc ?? (endsBeforeStart(form) ? t("endBeforeStart") : undefined)} />
              <TextField label={isAr ? "ساعة الانتهاء" : "End time"} name="endTime" type="time" ltr value={form.endTime ?? "23:59"} onChange={(endTime) => set({ endTime })} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-caption">
              <span className="font-semibold text-text-2">{isAr ? "مدة سريعة:" : "Quick duration:"}</span>
              {DURATION_PRESETS.map((hours) => (
                <button
                  key={hours}
                  type="button"
                  onClick={() => applyDurationHours(hours)}
                  className="rounded-sm border border-border bg-surface px-2 py-1 font-price font-semibold text-text transition-colors hover:border-primary hover:text-link"
                >
                  {hours >= 24 ? (isAr ? `${hours / 24} يوم` : `${hours / 24}d`) : (isAr ? `${hours} ساعة` : `${hours}h`)}
                </button>
              ))}
              {form.endDate ? (
                <button
                  type="button"
                  onClick={() => set({ endDate: "", endTime: "23:59" })}
                  className="rounded-sm border border-border bg-surface px-2 py-1 text-text-3 hover:text-text"
                >
                  {isAr ? "مفتوح بدون نهاية" : "No end time"}
                </button>
              ) : null}
            </div>
          </fieldset>

          <div className="max-w-xs">
            <TextField label={t("fields.priority")} name="priority" type="number" ltr value={form.priority} onChange={(priority) => set({ priority })} error={submit.errors.fields.priority} />
          </div>

          <OfferItems items={form.items} products={products} stockItems={stockItems} assemblies={assemblies} onChange={(items) => set({ items })} onReload={onReload} />
          <FormMessage message={submit.errors.general} />
          <div className="flex flex-wrap gap-2">
            {offer ? (
              <Button type="submit" variant="primary" icon={SaveIcon} loading={submit.busy} disabled={!offerValid(form)}>{t("save")}</Button>
            ) : (
              <>
                <Button type="button" variant="primary" icon={UploadIcon} loading={submit.busy} disabled={!offerValid(form)} onClick={() => void save(true)}>
                  {isAr ? "حفظ ونشر فوراً" : "Save & publish"}
                </Button>
                <Button type="submit" variant="secondary" icon={SaveIcon} loading={submit.busy} disabled={!offerValid(form)}>
                  {isAr ? "حفظ كمسودة" : "Save as draft"}
                </Button>
                <Button variant="ghost" onClick={onCancel}>{kit("cancel")}</Button>
              </>
            )}
          </div>
          {submit.dialog}
        </form>
      )}
    </div>
  );
}
