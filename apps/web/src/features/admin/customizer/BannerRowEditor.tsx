"use client";

import { ArrowDown, ArrowUp, Columns3, ImagePlus, Plus, Rows3, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { Select } from "@/components/ds/Select";
import { PromoBanner } from "@/components/ds/PromoBanner";
import { cx } from "@/components/ds/variants";
import { MAX_ROWS, ROW_SLOTS, changeRowLayout, placeBanner, type BannerRow, type RowLayout } from "@/lib/banner-row-rules";
import { useLoad } from "@/lib/hooks/use-load";
import { mediaUrl } from "@/lib/media";
import { fetchBanners, type StoreBanner } from "../banners/banners-api";
import { bannerScheduleState, bannerVisual } from "../banners/banner-rules";
import { CheckField } from "../settings/CheckField";
import { stepItem } from "./customizer-rules";

const proportions = { full: [1], equal: [1,1], wideFirst: [2,1], wideLast: [1,2], thirds: [1,1,1] } as const;
const patterns = Object.keys(ROW_SLOTS) as RowLayout[];

export function BannerRowEditor({ rows, change, manage }: {
  rows: BannerRow[];
  change: (rows: BannerRow[]) => void;
  manage: () => void;
}) {
  const t = useTranslations("admin.customizer.rows");
  const bt = useTranslations("admin.banners");
  const ar = useLocale() === "ar";
  const [phone, setPhone] = useState(false);
  const { state, reload } = useLoad(fetchBanners);
  const ads = state.status === "ready" ? state.data.filter(b => b.placement === "strip") : [];
  const used = new Set(rows.flatMap(r => r.bannerIds));
  const free = ads.filter(b => !used.has(b.id));
  const update = (index: number, next: BannerRow) =>
    change(rows.flatMap((row, i) => i === index ? next.bannerIds.length ? [next] : [] : [row]));
  const title = (ad: StoreBanner) => ar ? ad.titleAr : ad.titleEn;
  const label = (ad: StoreBanner) => title(ad) + " · " + bt(`states.${bannerScheduleState(ad, new Date())}`);
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl bg-surface-2/70 p-3 ring-1 ring-border">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 flex items-center gap-2 font-display text-h4 font-bold text-text">
          <Rows3 className="size-5 text-link" aria-hidden />{t("title")}
        </h2>
        <Button size="sm" variant="outline" iconStart={ImagePlus} onClick={manage}>{t("manage")}</Button>
      </div>
      <p className="m-0 text-small text-text-2">{t("hint")}</p>
      {state.status === "error" ? <Button variant="outline" onClick={reload}>{bt("retry")}</Button> :
        state.status === "loading" ? <div className="h-14 rounded-xl bg-surface motion-safe:animate-pulse" aria-busy /> : (
          <>
            {rows.length > 0 && <CheckField label={t("simulate")} checked={phone} onChange={setPhone} />}
            {rows.map((row, index) => (
              <div key={index} className="flex min-w-0 flex-col gap-3 rounded-xl bg-surface p-3 shadow-xs ring-1 ring-border">
                <div className="flex flex-wrap items-center gap-1">
                  <strong className="me-auto text-small text-text">{t("row", { number: index + 1 })}</strong>
                  <IconButton icon={ArrowUp} label={bt("moveUp")} disabled={!index} onClick={() => change(stepItem(rows, index, -1))} />
                  <IconButton icon={ArrowDown} label={bt("moveDown")} disabled={index === rows.length - 1} onClick={() => change(stepItem(rows, index, 1))} />
                  <IconButton icon={Trash2} label={t("remove")} onClick={() => change(rows.filter((_, i) => i !== index))} />
                </div>
                <div role="group" aria-label={t("shape")} className="grid grid-cols-5 gap-1.5">
                  {patterns.map(layout => (
                    <button key={layout} type="button" aria-pressed={row.layout === layout}
                      aria-label={t(layout)} title={t(layout)} onClick={() => update(index, changeRowLayout(row, layout))}
                      className={cx("flex h-11 gap-1 rounded-lg p-1.5 ring-1 motion-safe:transition-colors",
                        row.layout === layout ? "bg-primary-soft text-link ring-primary" : "bg-surface-2 text-text-3 ring-border hover:text-link")}>
                      {proportions[layout].map((ratio, i) => <span key={i} style={{ flex: ratio }} className="rounded-xs bg-current opacity-80" />)}
                    </button>
                  ))}
                </div>
                <span className="flex items-center gap-1.5 text-caption font-semibold text-link"><Columns3 className="size-4" aria-hidden />{t(row.layout)}</span>
                {Array.from({ length: Math.min(ROW_SLOTS[row.layout], row.bannerIds.length + 1) }, (_, i) => {
                  const id = row.bannerIds[i];
                  const selected = ads.find(ad => ad.id === id);
                  return (
                    <Select key={i} size="sm" label={t("slot", { number: i + 1 })} value={id ?? ""}
                      onChange={event => change(placeBanner(rows, index, i, event.target.value))}>
                      <option value="" disabled={i === 0 && row.bannerIds.length === 1}>{id ? t("detach") : t("choose")}</option>
                      {id && !selected && <option value={id}>{t("missing")}</option>}
                      {(id ? ads : free).map(ad => <option key={ad.id} value={ad.id}>
                        {used.has(ad.id) && ad.id !== id ? t("swap", { banner: label(ad) }) : label(ad)}
                      </option>)}
                    </Select>
                  );
                })}
                {row.bannerIds.length > 1 && <CheckField label={t("reverse")} checked={row.reverseMobile}
                  onChange={reverseMobile => update(index, { ...row, reverseMobile })} />}
                <div className={cx("flex min-w-0 gap-2", phone && (row.reverseMobile ? "flex-col-reverse" : "flex-col"))}>
                  {row.bannerIds.map((id, i) => {
                    const ad = ads.find(b => b.id === id);
                    if (!ad) return null;
                    const mobile = phone && !!ad.mobileImageStorageKey;
                    const key = (mobile ? ad.mobileImageStorageKey : ad.imageStorageKey) ?? ad.mobileImageStorageKey;
                    return <div key={id} className="min-w-0 overflow-hidden rounded-md bg-surface-2" style={{ flex: phone ? "auto" : proportions[row.layout][i] }}>
                      {key ? <PromoBanner placement="strip" previewDevice={phone ? "mobile" : "desktop"} title={title(ad)} href={null} ctaLabel=""
                        {...bannerVisual(null, mediaUrl(key))} focalX={mobile ? ad.mobileFocalX : ad.focalX} focalY={mobile ? ad.mobileFocalY : ad.focalY}
                        displayMode={ad.displayMode === "contain" ? "contain" : "cover"} className="h-full" />
                        : <span className="block truncate p-2 text-caption font-bold text-text">{title(ad)}</span>}
                    </div>;
                  })}
                </div>
              </div>
            ))}
            {free.length > 0 && rows.length < MAX_ROWS ? (
              <Button variant="outline" iconStart={Plus} onClick={() => change([...rows, { layout: "full", bannerIds: [free[0]!.id], reverseMobile: false }])}>
                {t("add")}
              </Button>
            ) : <p className="m-0 text-small text-text-2">{t(!ads.length ? "empty" : "assigned")}</p>}
          </>
        )}
    </section>
  );
}
