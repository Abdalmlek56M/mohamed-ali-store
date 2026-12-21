"use client";

import {
  ArrowDown,
  ArrowUp,
  Crosshair,
  ImagePlus,
  LayoutTemplate,
  Monitor,
  Pencil,
  Plus,
  Save,
  Smartphone,
  Trash2,
  X
} from "lucide-react";
import { useCallback, useRef, useState, type MouseEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { Drawer } from "@/components/ds/Drawer";
import { IconButton } from "@/components/ds/IconButton";
import { PromoBanner } from "@/components/ds/PromoBanner";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { formatDateTime } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { mediaUrl } from "@/lib/media";
import { DragItem, DragSort } from "../kit/DragSort";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { PageHeader } from "../kit/PageHeader";
import { BannerMediaPicker } from "./BannerMediaPicker";
import { PasteImageButton } from "../kit/PasteImageButton";
import { useToast } from "../kit/Toast";
import { useImagePaste } from "../kit/use-image-paste";
import { CheckField } from "../settings/CheckField";
import { useBannerArtwork } from "./use-banner-artwork";
import { saveBannerDraft } from "./banner-draft-rules";
import { BannerCropModal, type BannerCropResult } from "./BannerCropModal";
import {
  BANNER_DISPLAY_MODES,
  BANNER_LINK_TYPES,
  BANNER_OVERLAY_STRENGTHS,
  BANNER_PLACEMENTS,
  BANNER_SIZE_GUIDE,
  BANNER_TONES,
  bannerFormValid,
  cairoDateTimeLocalToIso,
  bannerScheduleState,
  bannerToForm,
  bannerVisual,
  clampFocal,
  emptyBannerForm,
  formToBannerInput,
  resolveBannerHref,
  type BannerDisplayMode,
  type BannerFormState,
  type BannerLinkType,
  type BannerOverlayStrength,
  type BannerPlacement,
  type BannerScheduleState,
  type BannerTargetDevice,
  type BannerTone
} from "./banner-rules";
import {
  createBanner,
  deleteBanner,
  fetchBanners,
  removeBannerImage,
  removeBannerMobileImage,
  reorderBanners,
  updateBanner,
  uploadBannerImage,
  uploadBannerMobileImage,
  type StoreBanner
} from "./banners-api";

const SCHEDULE_TONE: Record<BannerScheduleState, BadgeTone> = {
  live: "success",
  scheduled: "brand",
  expired: "warning",
  inactive: "neutral"
};

/** Phase 4 Banner Studio: desktop + mobile artwork, interactive crop/focal point, size guidance, scheduling, and true multi-viewport live preview before publishing. */
export function BannersScreen({ embedded = false, onChanged }: { embedded?: boolean; onChanged?: () => void } = {}) {
  const t = useTranslations("admin.banners");
  const hero = useTranslations("home.hero");
  const locale = useLocale();
  const isAr = locale === "ar";
  const toast = useToast();
  const { state, reload } = useLoad(useCallback(() => fetchBanners(), []));

  const [filterPlacement, setFilterPlacement] = useState<"all" | BannerPlacement>("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<StoreBanner | null>(null);
  const [form, setForm] = useState<BannerFormState>(() => emptyBannerForm());
  const [previewDevice, setPreviewDevice] = useState<BannerTargetDevice>("desktop");
  const [previewLang, setPreviewLang] = useState<"ar" | "en">(isAr ? "ar" : "en");
  const [saving, setSaving] = useState(false);
  const artwork = useBannerArtwork();
  const [deleting, setDeleting] = useState<StoreBanner | null>(null);
  const [reordering, setReordering] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [pendingUpload, setPendingUpload] = useState<BannerTargetDevice | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);

  const banners = state.status === "ready" ? state.data : [];
  const filteredBanners = filterPlacement === "all" ? banners : banners.filter((b) => b.placement === filterPlacement);
  const set = (patch: Partial<BannerFormState>) => setForm((cur) => ({ ...cur, ...patch }));

  function openNew() {
    setEditing(null);
    setForm({ ...emptyBannerForm(banners.length), placement: filterPlacement === "all" ? "hero" : filterPlacement });
    setPreviewDevice("desktop");
    setDrawerOpen(true);
  }

  function openEdit(banner: StoreBanner) {
    setEditing(banner);
    setForm(bannerToForm(banner));
    setPreviewDevice("desktop");
    setDrawerOpen(true);
  }

  async function handleSave() {
    if (saving || !bannerFormValid(form)) return;
    const payload = formToBannerInput(form);
    let saved = false;
    setSaving(true);
    try {
      const updated = await saveBannerDraft(artwork.draft, payload.isActive, {
        wasLive: editing?.isActive ?? false,
        save: (isActive) => editing
          ? updateBanner(editing.id, { ...payload, isActive, rowVersion: editing.rowVersion })
          : createBanner({ ...payload, isActive }),
        artwork: (banner, device, entry) => {
          if (device === "mobile") return entry ? uploadBannerMobileImage(banner.id, entry.file) : removeBannerMobileImage(banner.id);
          return entry ? uploadBannerImage(banner.id, entry.file) : removeBannerImage(banner.id);
        },
        applied: (banner, device) => {
          saved = true;
          setEditing(banner);
          if (device) artwork.stage(device, undefined);
        },
        publish: (banner) => updateBanner(banner.id, { ...payload, rowVersion: banner.rowVersion })
      });
      setForm(bannerToForm(updated));
      toast(t("saved"));
    } catch {
      toast(t(saved ? "partialSave" : "saveFailed"), "error");
    } finally {
      setSaving(false);
      if (saved) { reload(); onChanged?.(); }
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setSaving(true);
    try {
      await deleteBanner(deleting.id);
      toast(t("deleted"));
      setDeleting(null);
      if (editing?.id === deleting.id) setDrawerOpen(false);
      reload();
      onChanged?.();
    } catch {
      toast(t("saveFailed"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function saveReorder(orderedIds: string[]) {
    setReordering(true);
    try {
      await reorderBanners(orderedIds);
      reload();
      onChanged?.();
    } catch {
      toast(t("saveFailed"), "error");
    } finally {
      setReordering(false);
    }
  }

  async function handleMove(index: number, delta: -1 | 1) {
    const next = index + delta;
    if (next < 0 || next >= banners.length) return;
    const copy = [...banners];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(next, 0, moved);
    await saveReorder(copy.map((b) => b.id));
  }

  function handleDragReorder(activeId: string, overId: string) {
    if (filterPlacement !== "all") return;
    const from = banners.findIndex((b) => b.id === activeId);
    const to = banners.findIndex((b) => b.id === overId);
    if (from < 0 || to < 0 || from === to) return;
    const copy = [...banners];
    const [moved] = copy.splice(from, 1);
    if (!moved) return;
    copy.splice(to, 0, moved);
    void saveReorder(copy.map((b) => b.id));
  }

  function triggerUpload(target: BannerTargetDevice, banner?: StoreBanner) {
    if (banner) openEdit(banner);
    setPreviewDevice(target);
    setPendingUpload(target);
    fileRef.current?.click();
  }

  function openCropForFile(target: BannerTargetDevice, file: File) {
    setPendingUpload(target);
    setCropFile(file);
  }

  function handleCropConfirmed(result: BannerCropResult) {
    if (!pendingUpload) return;
    artwork.stage(pendingUpload, result.file);
    setPreviewDevice(pendingUpload);
    set(pendingUpload === "mobile"
      ? { mobileFocalX: result.focalX, mobileFocalY: result.focalY }
      : { focalX: result.focalX, focalY: result.focalY });
    setCropFile(null);
    setPendingUpload(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function closeDrawer() {
    if (saving) return;
    artwork.clear();
    setDrawerOpen(false);
    setPendingUpload(null);
    setCropFile(null);
  }

  const pasteHandlers = useImagePaste(
    (file) => openCropForFile(previewDevice, file),
    !drawerOpen || saving || !!cropFile
  );

  if (state.status === "loading") return <LoadingCard className="h-64" />;
  if (state.status === "error") return <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={reload} />;

  const now = new Date();
  const previewIsAr = previewLang === "ar";
  const previewTitle = previewIsAr
    ? (form.titleAr || form.titleEn || t("previewPlaceholder"))
    : (form.titleEn || form.titleAr || t("previewPlaceholder"));
  const previewSubtitle = previewIsAr ? (form.subtitleAr || form.subtitleEn) : (form.subtitleEn || form.subtitleAr);
  const previewHref = resolveBannerHref(form.linkType, form.linkTarget);
  const previewCta = previewIsAr ? (form.ctaLabelAr || form.ctaLabelEn) : (form.ctaLabelEn || form.ctaLabelAr);
  const desktopImgUrl = artwork.draft.desktop !== undefined ? artwork.draft.desktop?.url : editing?.imageStorageKey ? mediaUrl(editing.imageStorageKey) : undefined;
  const mobileImgUrl = artwork.draft.mobile !== undefined ? artwork.draft.mobile?.url : editing?.mobileImageStorageKey ? mediaUrl(editing.mobileImageStorageKey) : undefined;
  const activePreviewImg = previewDevice === "mobile" ? (mobileImgUrl ?? desktopImgUrl) : (desktopImgUrl ?? mobileImgUrl);
  const showingMobileArtwork = Boolean(mobileImgUrl && (!desktopImgUrl || previewDevice === "mobile"));
  const activeFocalX = showingMobileArtwork ? form.mobileFocalX : form.focalX;
  const activeFocalY = showingMobileArtwork ? form.mobileFocalY : form.focalY;
  const sizeGuide = BANNER_SIZE_GUIDE[form.placement];

  function handlePreviewFocalClick(event: MouseEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const x = clampFocal(((event.clientX - box.left) / box.width) * 100);
    const y = clampFocal(((event.clientY - box.top) / box.height) * 100);
    if (showingMobileArtwork) set({ mobileFocalX: x, mobileFocalY: y });
    else set({ focalX: x, focalY: y });
  }

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          if (picked && pendingUpload) {
            setCropFile(picked);
          }
        }}
      />

      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="m-0 font-display text-h3 font-bold text-text">{t("title")}</h2>
          <Button size="sm" variant="primary" iconStart={Plus} onClick={openNew}>{t("new")}</Button>
        </div>
      ) : <PageHeader
        title={t("title")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" iconStart={LayoutTemplate} href="/admin/customizer">
              {t("openCustomizer")}
            </Button>
            <Button variant="primary" size="sm" iconStart={Plus} onClick={openNew}>
              {t("new")}
            </Button>
          </div>
        }
      />}

      {/* Placement Filter Tabs + Size Guide Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-md bg-surface-2 p-1 ring-1 ring-border">
          {(["all", ...BANNER_PLACEMENTS] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filterPlacement === key}
              onClick={() => setFilterPlacement(key)}
              className={cx(
                "rounded-xs px-3 py-1.5 text-small font-semibold transition-colors",
                filterPlacement === key ? "bg-surface text-text shadow-xs" : "text-text-2 hover:text-text"
              )}
            >
              {key === "all" ? t("filters.all", { count: banners.length }) : t(`placements.${key}`)}
            </button>
          ))}
        </div>
      </div>

      {filteredBanners.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-surface p-10 text-center shadow-xs">
          <p className="m-0 text-body font-semibold text-text">{t("empty")}</p>
          <p className="m-0 max-w-md text-small text-text-2">{t("emptyHint")}</p>
          <Button variant="primary" size="sm" iconStart={Plus} onClick={openNew}>
            {t("new")}
          </Button>
        </div>
      ) : (
        <DragSort onMove={handleDragReorder}>
          <ul className="m-0 grid list-none gap-4 p-0 lg:grid-cols-2">
            {filteredBanners.map((banner, index) => {
              const sched = bannerScheduleState(banner, now);
              const title = isAr ? banner.titleAr : banner.titleEn;
              const subtitle = isAr ? banner.subtitleAr : banner.subtitleEn;
              const cta = isAr ? banner.ctaLabelAr : banner.ctaLabelEn;
              const href = resolveBannerHref(banner.linkType, banner.linkTarget);
              const placementKey = (BANNER_PLACEMENTS.find((p) => p === banner.placement) ?? "hero");
              return (
                <DragItem
                  key={banner.id}
                  id={banner.id}
                  handle
                  disabled={filterPlacement !== "all" || reordering}
                  label={title}
                  onStep={(delta) => void handleMove(index, delta)}
                  className="flex flex-col overflow-hidden rounded-2xl bg-surface shadow-xs ring-1 ring-border/60 transition-shadow duration-200 ease-standard hover:shadow-md"
                >
                  <div className="p-3">
                    <PromoBanner
                      size="sm"
                      placement={BANNER_PLACEMENTS.find((p) => p === banner.placement) ?? "hero"}
                      tone={(BANNER_TONES.find((k) => k === banner.tone) ?? "navy")}
                      title={title}
                      {...(subtitle ? { text: subtitle } : {})}
                      ctaLabel={cta || hero(href === "/builder" ? "builder.cta" : "details")}
                      href={href}
                      {...bannerVisual(href,
                        banner.imageStorageKey ? mediaUrl(banner.imageStorageKey) : undefined,
                        banner.mobileImageStorageKey ? mediaUrl(banner.mobileImageStorageKey) : undefined
                      )}
                      focalX={banner.focalX}
                      focalY={banner.focalY}
                      mobileFocalX={banner.mobileFocalX}
                      mobileFocalY={banner.mobileFocalY}
                      displayMode={banner.displayMode === "contain" ? "contain" : "cover"}
                      overlayStrength={banner.overlayStrength === "none" || banner.overlayStrength === "strong" ? banner.overlayStrength : "auto"}
                      icon="offers"
                    />
                  </div>
                  <div className="flex flex-col gap-2.5 border-t border-border bg-surface-2 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={SCHEDULE_TONE[sched]}>{t(`states.${sched}`)}</Badge>
                        <Badge tone="neutral">{t(`placements.${placementKey}`)}</Badge>
                        {banner.imageStorageKey ? <Badge tone="success">{t("badges.desktopArt")}</Badge> : null}
                        {banner.mobileImageStorageKey ? <Badge tone="brand">{t("badges.mobileArt")}</Badge> : null}
                        {href ? (
                          <span dir="ltr" className="max-w-44 truncate rounded-xs bg-surface px-1.5 py-0.5 font-mono text-caption text-text-2">
                            {href}
                          </span>
                        ) : null}
                      </div>
                      {filterPlacement === "all" ? (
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
                      ) : null}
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
                        iconStart={Monitor}
                        loading={saving}
                        onClick={() => triggerUpload("desktop", banner)}
                      >
                        {banner.imageStorageKey ? t("replaceDesktop") : t("uploadDesktop")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        iconStart={Smartphone}
                        loading={saving}
                        onClick={() => triggerUpload("mobile", banner)}
                      >
                        {banner.mobileImageStorageKey ? t("replaceMobile") : t("uploadMobile")}
                      </Button>
                      <Button size="sm" variant="ghost" iconStart={Trash2} onClick={() => setDeleting(banner)}>
                        {t("delete")}
                      </Button>
                    </div>
                  </div>
                </DragItem>
              );
            })}
          </ul>
        </DragSort>
      )}

      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        title={editing ? t("editTitle") : t("new")}
        side="end"
        wide
      >
        <form
          className="flex flex-col gap-4"
          inert={saving}
          {...pasteHandlers}
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
        >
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

          {/* Artwork preview before activating the campaign. */}
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-caption font-semibold text-text">{t("livePreview")}</span>
                {!form.isActive ? <Badge tone="neutral">{t("previewDraftHint")}</Badge> : null}
              </div>
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-0.5 rounded-sm bg-surface p-0.5 ring-1 ring-border">
                  {(["desktop", "mobile"] as const).map((dev) => (
                    <button
                      key={dev}
                      type="button"
                      aria-pressed={previewDevice === dev}
                      onClick={() => setPreviewDevice(dev)}
                      className={cx(
                        "inline-flex items-center gap-1 rounded-xs px-2 py-1 text-caption font-semibold",
                        previewDevice === dev ? "bg-primary text-on-primary" : "text-text-2 hover:text-text"
                      )}
                    >
                      {dev === "desktop" ? <Monitor className="size-3.5" strokeWidth={ICON_STROKE} /> : <Smartphone className="size-3.5" strokeWidth={ICON_STROKE} />}
                      <span>{t(`devices.${dev}`)}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-0.5 rounded-sm bg-surface p-0.5 ring-1 ring-border">
                  {(["ar", "en"] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      aria-pressed={previewLang === lang}
                      onClick={() => setPreviewLang(lang)}
                      className={cx(
                        "rounded-xs px-2 py-1 text-caption font-semibold uppercase",
                        previewLang === lang ? "bg-secondary text-on-secondary" : "text-text-2 hover:text-text"
                      )}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div dir={previewIsAr ? "rtl" : "ltr"} className={cx("mx-auto w-full transition-[max-width] duration-200", previewDevice === "mobile" ? "max-w-[375px]" : "max-w-full")}>
              <PromoBanner
                placement={form.placement}
                previewDevice={showingMobileArtwork ? "mobile" : "desktop"}
                size={form.placement === "hero" ? "lg" : "sm"}
                tone={form.tone}
                title={previewTitle}
                {...(previewSubtitle ? { text: previewSubtitle } : {})}
                ctaLabel={previewCta || hero(previewHref === "/builder" ? "builder.cta" : "details")}
                href={previewHref}
                {...bannerVisual(previewHref, activePreviewImg)}
                focalX={activeFocalX}
                focalY={activeFocalY}
                mobileFocalX={form.mobileFocalX}
                mobileFocalY={form.mobileFocalY}
                displayMode={form.displayMode}
                overlayStrength={form.overlayStrength}
                icon="offers"
              />
            </div>

            {/* Interactive Focal Point Picker when artwork is uploaded */}
            {activePreviewImg ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2 text-caption text-text-2">
                <span className="inline-flex items-center gap-1.5">
                  <Crosshair className="size-3.5 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  {t("focalLabel", { x: activeFocalX, y: activeFocalY })}
                </span>
                <button
                  type="button"
                  onClick={handlePreviewFocalClick}
                  className="relative h-12 w-24 cursor-crosshair overflow-hidden rounded-xs border border-primary/50 bg-surface"
                  title={t("focalClickHint")}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- focal point picker thumbnail */}
                  <img src={activePreviewImg} alt="" className="h-full w-full object-cover" />
                  <span
                    aria-hidden="true"
                    style={{ left: `${activeFocalX}%`, top: `${activeFocalY}%` }}
                    className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-on-primary bg-primary"
                  />
                </button>
              </div>
            ) : null}
          </div>

          {artwork.changed ? <p role="status" className="rounded-xl bg-primary-soft p-3 text-small text-text">
            {t(editing?.isActive ? "liveArtworkHint" : "stagedHint")}
          </p> : null}

          <p className="m-0 text-small text-text-2">{t("safeArea")}</p>
          <div className="grid gap-3 rounded-xl border border-border bg-surface-2/40 p-3 sm:grid-cols-2">
            {(["desktop", "mobile"] as const).map((target) => {
              const hasImg = target === "mobile" ? Boolean(mobileImgUrl) : Boolean(desktopImgUrl);
              const savedImage = target === "mobile" ? editing?.mobileImageStorageKey : editing?.imageStorageKey;
              const spec = sizeGuide[target];
              return (
                <div key={target} className="flex flex-col gap-2 rounded-md border border-border bg-surface p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-small font-semibold text-text">
                      {target === "desktop" ? <Monitor className="size-4 text-link" strokeWidth={ICON_STROKE} /> : <Smartphone className="size-4 text-link" strokeWidth={ICON_STROKE} />}
                      {t(`artwork.${target}`)}
                    </span>
                    <span dir="ltr" className="font-mono text-caption text-text-3">{spec.label}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        iconStart={ImagePlus}
                        loading={saving}
                        onClick={() => triggerUpload(target)}
                      >
                        {hasImg ? t("replaceImage") : t("uploadImage")}
                      </Button>
                      <BannerMediaPicker device={target} disabled={saving} onPick={file => openCropForFile(target, file)} />
                      <PasteImageButton
                        onImage={(file) => openCropForFile(target, file)}
                        disabled={saving}
                      />
                      {hasImg ? (
                        <IconButton
                          size="sm"
                          variant="ghost"
                          icon={X}
                          label={t("removeImage")}
                          disabled={saving}
                          onClick={() => artwork.stage(target, savedImage ? null : undefined)}
                        />
                      ) : null}
                  </div>
                </div>
              );
            })}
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

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label={t("fields.displayMode")}
              value={form.displayMode}
              onChange={(event) => set({ displayMode: event.target.value as BannerDisplayMode })}
            >
              {BANNER_DISPLAY_MODES.map((mode) => (
                <option key={mode} value={mode}>{t(`displayModes.${mode}`)}</option>
              ))}
            </Select>
            <Select
              label={t("fields.overlayStrength")}
              value={form.overlayStrength}
              onChange={(event) => set({ overlayStrength: event.target.value as BannerOverlayStrength })}
            >
              {BANNER_OVERLAY_STRENGTHS.map((strength) => (
                <option key={strength} value={strength}>{t(`overlayStrengths.${strength}`)}</option>
              ))}
            </Select>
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

          <p className="m-0 text-small font-semibold text-text">{t("cairoSchedule")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={t("fields.startsAt")}
              error={form.startsAt && !cairoDateTimeLocalToIso(form.startsAt) ? t("invalidTime") : undefined}
              type="datetime-local"
              dir="ltr"
              value={form.startsAt}
              onChange={(event) => set({ startsAt: event.target.value })}
            />
            <TextField
              label={t("fields.endsAt")}
              error={form.endsAt && !cairoDateTimeLocalToIso(form.endsAt) ? t("invalidTime") : undefined}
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
            <Button type="button" variant="ghost" onClick={closeDrawer}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      </Drawer>

      <BannerCropModal
        key={cropFile ? `${editing?.id}-${pendingUpload}-${cropFile.name}-${cropFile.size}` : "closed"}
        open={cropFile !== null && pendingUpload !== null}
        file={cropFile}
        placement={form.placement}
        target={pendingUpload ?? "desktop"}
        initialFocalX={pendingUpload === "mobile" ? form.mobileFocalX : form.focalX}
        initialFocalY={pendingUpload === "mobile" ? form.mobileFocalY : form.focalY}
        busy={saving}
        onClose={() => {
          setCropFile(null);
          setPendingUpload(null);
          if (fileRef.current) fileRef.current.value = "";
        }}
        onConfirm={handleCropConfirmed}
      />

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
