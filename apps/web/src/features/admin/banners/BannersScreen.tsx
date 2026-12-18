"use client";

import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { Drawer } from "@/components/ds/Drawer";
import { IconButton } from "@/components/ds/IconButton";
import { PromoBanner } from "@/components/ds/PromoBanner";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import { formatDateTime } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { mediaUrl } from "@/lib/media";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { PageHeader } from "../kit/PageHeader";
import { useToast } from "../kit/Toast";
import { CheckField } from "../settings/CheckField";
import {
  BANNER_LINK_TYPES,
  BANNER_PLACEMENTS,
  BANNER_TONES,
  bannerFormValid,
  bannerScheduleState,
  bannerToForm,
  emptyBannerForm,
  formToBannerInput,
  bannerVisual,
  resolveBannerHref,
  type BannerFormState,
  type BannerLinkType,
  type BannerPlacement,
  type BannerScheduleState,
  type BannerTone
} from "./banner-rules";
import {
  createBanner,
  deleteBanner,
  fetchBanners,
  removeBannerImage,
  reorderBanners,
  updateBanner,
  uploadBannerImage,
  type StoreBanner
} from "./banners-api";

const SCHEDULE_TONE: Record<BannerScheduleState, BadgeTone> = {
  live: "success",
  scheduled: "brand",
  expired: "warning",
  inactive: "neutral"
};

/** ADM-Banners: manage storefront hero slider & promotional strip banners with live preview, scheduling, ordering, and image upload. */
export function BannersScreen() {
  const t = useTranslations("admin.banners");
  const hero = useTranslations("home.hero");
  const locale = useLocale();
  const isAr = locale === "ar";
  const toast = useToast();
  const { state, reload } = useLoad(useCallback(() => fetchBanners(), []));

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<StoreBanner | null>(null);
  const [form, setForm] = useState<BannerFormState>(() => emptyBannerForm());
  const [saving, setSaving] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<StoreBanner | null>(null);
  const [reordering, setReordering] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploadTargetId, setUploadTargetId] = useState<string | null>(null);

  const banners = state.status === "ready" ? state.data : [];
  const set = (patch: Partial<BannerFormState>) => setForm((cur) => ({ ...cur, ...patch }));

  function openNew() {
    setEditing(null);
    setForm(emptyBannerForm(banners.length));
    setDrawerOpen(true);
  }

  function openEdit(banner: StoreBanner) {
    setEditing(banner);
    setForm(bannerToForm(banner));
    setDrawerOpen(true);
  }

  async function handleSave() {
    if (!bannerFormValid(form)) return;
    setSaving(true);
    try {
      const payload = formToBannerInput(form);
      if (editing) {
        await updateBanner(editing.id, { ...payload, rowVersion: editing.rowVersion });
      } else {
        await createBanner(payload);
      }
      toast(t("saved"));
      setDrawerOpen(false);
      reload();
    } catch {
      toast(t("saveFailed"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setSaving(true);
    try {
      await deleteBanner(deleting.id);
      toast(t("deleted"));
      setDeleting(null);
      reload();
    } catch {
      toast(t("saveFailed"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleMove(index: number, delta: -1 | 1) {
    const next = index + delta;
    if (next < 0 || next >= banners.length) return;
    const copy = [...banners];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(next, 0, moved);
    setReordering(true);
    try {
      await reorderBanners(copy.map((b) => b.id));
      reload();
    } catch {
      toast(t("saveFailed"), "error");
    } finally {
      setReordering(false);
    }
  }

  function triggerUpload(bannerId: string) {
    setUploadTargetId(bannerId);
    fileRef.current?.click();
  }

  async function onFileSelected(file: File | undefined) {
    if (!file || !uploadTargetId) return;
    setUploadingId(uploadTargetId);
    try {
      const updated = await uploadBannerImage(uploadTargetId, file);
      if (editing?.id === updated.id) setEditing(updated);
      toast(t("imageUploaded"));
      reload();
    } catch {
      toast(t("imageFailed"), "error");
    } finally {
      setUploadingId(null);
      setUploadTargetId(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleRemoveImage(bannerId: string) {
    setUploadingId(bannerId);
    try {
      const updated = await removeBannerImage(bannerId);
      if (editing?.id === updated.id) setEditing(updated);
      toast(t("imageRemoved"));
      reload();
    } catch {
      toast(t("imageFailed"), "error");
    } finally {
      setUploadingId(null);
    }
  }

  if (state.status === "loading") return <LoadingCard className="h-64" />;
  if (state.status === "error") return <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={reload} />;

  const now = new Date();
  const previewTitle = isAr ? (form.titleAr || form.titleEn || t("previewPlaceholder")) : (form.titleEn || form.titleAr || t("previewPlaceholder"));
  const previewSubtitle = isAr ? (form.subtitleAr || form.subtitleEn) : (form.subtitleEn || form.subtitleAr);
  const previewHref = resolveBannerHref(form.linkType, form.linkTarget);
  const previewCta = isAr ? (form.ctaLabelAr || form.ctaLabelEn) : (form.ctaLabelEn || form.ctaLabelAr);

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(event) => void onFileSelected(event.target.files?.[0])}
      />

      <PageHeader
        title={t("title")}
        actions={
          <Button variant="primary" size="sm" iconStart={Plus} onClick={openNew}>
            {t("new")}
          </Button>
        }
      />

      {banners.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-surface p-10 text-center shadow-xs">
          <p className="m-0 text-body font-semibold text-text">{t("empty")}</p>
          <p className="m-0 max-w-md text-small text-text-2">{t("emptyHint")}</p>
          <Button variant="primary" size="sm" iconStart={Plus} onClick={openNew}>
            {t("new")}
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {banners.map((banner, index) => {
            const sched = bannerScheduleState(banner, now);
            const title = isAr ? banner.titleAr : banner.titleEn;
            const subtitle = isAr ? banner.subtitleAr : banner.subtitleEn;
            const cta = isAr ? banner.ctaLabelAr : banner.ctaLabelEn;
            const href = resolveBannerHref(banner.linkType, banner.linkTarget);
            return (
              <article key={banner.id} className="flex flex-col overflow-hidden rounded-2xl bg-surface shadow-xs ring-1 ring-border/60 transition-shadow duration-200 ease-standard hover:shadow-md">
                <div className="p-3">
                  <PromoBanner
                    size="sm"
                    tone={(BANNER_TONES.find((k) => k === banner.tone) ?? "navy")}
                    title={title}
                    {...(subtitle ? { text: subtitle } : {})}
                    ctaLabel={cta || hero(href === "/builder" ? "builder.cta" : "details")}
                    href={href}
                    {...bannerVisual(href, banner.imageStorageKey ? mediaUrl(banner.imageStorageKey) : undefined)}
                    icon="offers"
                  />
                </div>
                <div className="flex flex-col gap-2.5 border-t border-border bg-surface-2 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={SCHEDULE_TONE[sched]}>{t(`states.${sched}`)}</Badge>
                      <Badge tone="neutral">{t(`placements.${banner.placement === "strip" ? "strip" : "hero"}`)}</Badge>
                      {href ? (
                        <span dir="ltr" className="max-w-44 truncate rounded-xs bg-surface px-1.5 py-0.5 font-mono text-caption text-text-2">
                          {href}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1">
                      <IconButton
                        size="sm"
                        variant="ghost"
                        icon={ArrowUp}
                        disabled={reordering || index === 0}
                        onClick={() => void handleMove(index, -1)}
                        label={t("moveUp")}
                      />
                      <IconButton
                        size="sm"
                        variant="ghost"
                        icon={ArrowDown}
                        disabled={reordering || index === banners.length - 1}
                        onClick={() => void handleMove(index, 1)}
                        label={t("moveDown")}
                      />
                    </div>
                  </div>

                  {(banner.startsAtUtc || banner.endsAtUtc) ? (
                    <p className="m-0 text-caption text-text-3">
                      {banner.startsAtUtc ? `${t("starts")}: ${formatDateTime(banner.startsAtUtc, locale)}` : ""}
                      {banner.startsAtUtc && banner.endsAtUtc ? " · " : ""}
                      {banner.endsAtUtc ? `${t("ends")}: ${formatDateTime(banner.endsAtUtc, locale)}` : ""}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button size="sm" variant="outline" iconStart={Pencil} onClick={() => openEdit(banner)}>
                      {t("edit")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      iconStart={ImagePlus}
                      loading={uploadingId === banner.id}
                      onClick={() => triggerUpload(banner.id)}
                    >
                      {banner.imageStorageKey ? t("replaceImage") : t("uploadImage")}
                    </Button>
                    {banner.imageStorageKey ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        iconStart={X}
                        loading={uploadingId === banner.id}
                        onClick={() => void handleRemoveImage(banner.id)}
                      >
                        {t("removeImage")}
                      </Button>
                    ) : null}
                    <Button size="sm" variant="ghost" iconStart={Trash2} onClick={() => setDeleting(banner)}>
                      {t("delete")}
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? t("editTitle") : t("new")}
        side="end"
        wide
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
        >
          {/* Live Visual Preview */}
          <div className="flex flex-col gap-1.5">
            <span className="text-caption font-semibold text-text-2">{t("livePreview")}</span>
            <PromoBanner
              size={form.placement === "hero" ? "lg" : "sm"}
              tone={form.tone}
              title={previewTitle}
              {...(previewSubtitle ? { text: previewSubtitle } : {})}
              ctaLabel={previewCta || hero(previewHref === "/builder" ? "builder.cta" : "details")}
              href={previewHref}
              {...bannerVisual(previewHref, editing?.imageStorageKey ? mediaUrl(editing.imageStorageKey) : undefined)}
              icon="offers"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={t("fields.titleAr")}
              dir="rtl"
              required
              value={form.titleAr}
              onChange={(event) => set({ titleAr: event.target.value })}
            />
            <TextField
              label={t("fields.titleEn")}
              dir="ltr"
              required
              value={form.titleEn}
              onChange={(event) => set({ titleEn: event.target.value })}
            />
            <TextField
              label={t("fields.subtitleAr")}
              dir="rtl"
              value={form.subtitleAr}
              onChange={(event) => set({ subtitleAr: event.target.value })}
            />
            <TextField
              label={t("fields.subtitleEn")}
              dir="ltr"
              value={form.subtitleEn}
              onChange={(event) => set({ subtitleEn: event.target.value })}
            />
            <TextField
              label={t("fields.ctaAr")}
              dir="rtl"
              value={form.ctaLabelAr}
              onChange={(event) => set({ ctaLabelAr: event.target.value })}
            />
            <TextField
              label={t("fields.ctaEn")}
              dir="ltr"
              value={form.ctaLabelEn}
              onChange={(event) => set({ ctaLabelEn: event.target.value })}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label={t("fields.placement")}
              value={form.placement}
              onChange={(event) => set({ placement: event.target.value as BannerPlacement })}
            >
              {BANNER_PLACEMENTS.map((p) => (
                <option key={p} value={p}>{t(`placements.${p}`)}</option>
              ))}
            </Select>
            <Select
              label={t("fields.tone")}
              value={form.tone}
              onChange={(event) => set({ tone: event.target.value as BannerTone })}
            >
              {BANNER_TONES.map((tone) => (
                <option key={tone} value={tone}>{t(`tones.${tone}`)}</option>
              ))}
            </Select>
            <TextField
              label={t("fields.sortOrder")}
              type="number"
              dir="ltr"
              value={form.sortOrder}
              onChange={(event) => set({ sortOrder: event.target.value })}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label={t("fields.linkType")}
              value={form.linkType}
              onChange={(event) => set({ linkType: event.target.value as BannerLinkType })}
            >
              {BANNER_LINK_TYPES.map((lt) => (
                <option key={lt} value={lt}>{t(`linkTypes.${lt}`)}</option>
              ))}
            </Select>
            {form.linkType !== "none" ? (
              <TextField
                label={t("fields.linkTarget")}
                dir="ltr"
                required
                placeholder={t(`linkPlaceholders.${form.linkType}`)}
                value={form.linkTarget}
                onChange={(event) => set({ linkTarget: event.target.value })}
              />
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={t("fields.startsAt")}
              type="datetime-local"
              dir="ltr"
              value={form.startsAt}
              onChange={(event) => set({ startsAt: event.target.value })}
            />
            <TextField
              label={t("fields.endsAt")}
              type="datetime-local"
              dir="ltr"
              value={form.endsAt}
              onChange={(event) => set({ endsAt: event.target.value })}
            />
          </div>

          <CheckField
            label={t("fields.isActive")}
            checked={form.isActive}
            onChange={(isActive) => set({ isActive })}
          />

          <div className="flex flex-wrap gap-2 pt-2">
            <Button type="submit" variant="primary" iconStart={Save} loading={saving} disabled={!bannerFormValid(form)}>
              {t("save")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setDrawerOpen(false)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      </Drawer>

      <ConfirmDialog
        open={deleting !== null}
        title={t("deleteConfirm.title")}
        description={t("deleteConfirm.body")}
        confirmLabel={t("delete")}
        tone="danger"
        busy={saving}
        onClose={() => setDeleting(null)}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
