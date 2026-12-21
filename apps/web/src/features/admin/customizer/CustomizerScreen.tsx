"use client";

import { MediaLibrary } from "../media/MediaLibrary";
import dynamic from "next/dynamic";
import { PreviewFrame } from "./PreviewFrame";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  History,
  Image as ImageIcon,
  Layers,
  PanelTop,
  PanelBottom,
  Monitor,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Sliders,
  Smartphone,
  Tablet,
  Tag,
  Undo2
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { Drawer } from "@/components/ds/Drawer";
import { IconButton } from "@/components/ds/IconButton";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import {
  normalizeStorefrontLayout,
  type BuiltInSectionKey,
  type CatalogCardVariant,
  type CustomizerSection,
  type HeroLayoutMode,
  type MobileHeroLayoutMode,
  type StorefrontLayout
} from "@/lib/storefront-layout";
import { Dialog } from "../kit/Dialog";
import { DragItem, DragSort } from "../kit/DragSort";
import { toFormErrors } from "../kit/form-errors";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { PageHeader } from "../kit/PageHeader";
import { useToast } from "../kit/Toast";
import { CheckField } from "../settings/CheckField";
import {
  discardCustomizerDraft,
  fetchCustomizer,
  fetchPickerCategories,
  publishCustomizer,
  rollbackCustomizer,
  saveCustomizerDraft,
  type CustomizerAdminView,
  type CustomizerRevision,
  type PickerCategory
} from "./customizer-api";
import {
  MAX_CUSTOM_SECTIONS,

  createCustomSection,
  layoutsEqual,
  moveItemById,
  patchSection,
  removeCustomSection,
  stepItem,
  toggleHeaderNavLink,
  type PreviewViewport
} from "./customizer-rules";
import { SectionInspector } from "./SectionInspector";
import { BannerRowEditor } from "./BannerRowEditor";
import { usePermissions } from "../use-permissions";

const Campaigns = dynamic(() => import("../banners/BannersScreen").then(m => m.BannersScreen), {
  loading: () => <LoadingCard className="h-64" />
});

type EditorTab = "homepage" | "campaigns" | "header" | "catalog" | "footer" | "hub";

/** Unified Shopify-style Storefront Customizer: draft editing, multi-viewport live preview, conscious publishing, and version rollback. */
export function CustomizerScreen() {
  const t = useTranslations("admin.customizer");
  const locale = useLocale();
  const isAr = locale === "ar";
  const toast = useToast();
  const { has } = usePermissions();

  const loadAll = useCallback(async () => {
    const [customizer, categories] = await Promise.all([
      fetchCustomizer(),
      fetchPickerCategories().catch(() => [] as PickerCategory[])
    ]);
    return { customizer, categories };
  }, []);

  const { state, reload } = useLoad(loadAll);
  const [overrideServerView, setOverrideServerView] = useState<CustomizerAdminView | null>(null);
  const [editedLayout, setEditedLayout] = useState<StorefrontLayout | null>(null);
  const [tab, setTab] = useState<EditorTab>("homepage");
  const [previewOnly, setPreviewOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [viewport, setViewport] = useState<PreviewViewport>("desktop");
  const [previewLocale, setPreviewLocale] = useState<"en" | "ar">(isAr ? "ar" : "en");
  const [previewTick, setPreviewTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishNote, setPublishNote] = useState("");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState<CustomizerRevision | null>(null);

  const serverView = overrideServerView ?? (state.status === "ready" ? state.data.customizer : null);
  const savedBaseline = useMemo(
    () => normalizeStorefrontLayout(serverView?.draft ?? serverView?.published),
    [serverView]
  );
  const layout = editedLayout ?? savedBaseline;
  const setLayout = (updater: StorefrontLayout | ((cur: StorefrontLayout) => StorefrontLayout)) => {
    setEditedLayout((cur) => {
      const base = cur ?? savedBaseline;
      return typeof updater === "function" ? updater(base) : updater;
    });
  };

  const hasUnsavedEdits = serverView !== null && !layoutsEqual(layout, savedBaseline);
  const hasServerDraft = serverView?.hasDraft ?? false;

  const categories = state.status === "ready" ? state.data.categories : [];
  const customSectionCount = layout.homepage.sections.filter((s) => s.type === "productCollection").length;

  function applyServer(next: CustomizerAdminView) {
    setOverrideServerView(next);
    setEditedLayout(null);
    setPreviewTick((tick) => tick + 1);
  }

  async function handleSaveDraft() {
    if (!serverView) return;
    setBusy(true);
    try {
      const next = await saveCustomizerDraft(layout, serverView.rowVersion);
      applyServer(next);
      toast(t("messages.draftSaved"));
    } catch (error) {
      toast(toFormErrors(error, t("messages.saveFailed")).general ?? t("messages.saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleDiscardDraft() {
    if (!serverView) return;
    setBusy(true);
    try {
      if (serverView.hasDraft) {
        const next = await discardCustomizerDraft(serverView.rowVersion);
        applyServer(next);
      } else {
        setLayout(normalizeStorefrontLayout(serverView.published));
      }
      setDiscardOpen(false);
      toast(t("messages.draftDiscarded"));
    } catch (error) {
      toast(toFormErrors(error, t("messages.saveFailed")).general ?? t("messages.saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish() {
    if (!serverView) return;
    setBusy(true);
    try {
      const next = await publishCustomizer(layout, publishNote.trim() || null, serverView.rowVersion);
      applyServer(next);
      setPublishOpen(false);
      setPublishNote("");
      toast(t("messages.published", { version: next.publishedVersion }));
    } catch (error) {
      toast(toFormErrors(error, t("messages.saveFailed")).general ?? t("messages.saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleRollback() {
    if (!serverView || !rollbackTarget) return;
    setBusy(true);
    try {
      const next = await rollbackCustomizer(rollbackTarget.versionNumber, serverView.rowVersion);
      applyServer(next);
      setRollbackTarget(null);
      setHistoryOpen(false);
      toast(t("messages.rolledBack", { version: rollbackTarget.versionNumber }));
    } catch (error) {
      toast(toFormErrors(error, t("messages.saveFailed")).general ?? t("messages.saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  }

  function updateSections(next: CustomizerSection[]) {
    setLayout((cur) => ({ ...cur, homepage: { ...cur.homepage, sections: next } }));
  }

  function handleAddSection() {
    const added = createCustomSection(layout.homepage.sections);
    if (!added) return;
    updateSections([...layout.homepage.sections, added]);
    setExpandedId(added.id);
  }

  if (state.status === "loading" && !serverView) return <LoadingCard className="h-96" />;
  if (state.status === "error" && !serverView) return <ErrorPanel message={t("messages.loadFailed")} retryLabel={t("actions.retry")} onRetry={reload} />;

  const previewHref = previewLocale === "ar" ? `/ar/store-preview?v=${previewTick}` : `/store-preview?v=${previewTick}`;

  const sectionLabel = (section: CustomizerSection) => {
    if (section.type === "builtIn") return t(`builtInSections.${section.id as BuiltInSectionKey}`);
    return (isAr ? section.titleAr || section.titleEn : section.titleEn || section.titleAr) || t("section.untitled");
  };

  const tabItems = [
    { key: "homepage", label: t("tabs.homepage"), icon: Layers },
    { key: "campaigns", label: t("campaigns"), icon: ImageIcon },
    { key: "header", label: t("tabs.header"), icon: PanelTop },
    { key: "catalog", label: t("tabs.catalog"), icon: Tag },
    { key: "footer", label: t("tabs.footer"), icon: PanelBottom },
    { key: "hub", label: t("tabs.hub"), icon: Sliders }
  ] as const;

  const hubLinks = [
    { href: "/admin/settings?section=store-info", icon: Palette, title: t("hub.identityTitle"), body: t("hub.identityBody") },
    ...(has("Catalog.ManageProducts") ? [{ href: "/admin/builds", icon: Cpu, title: t("hub.buildsTitle"), body: t("hub.buildsBody") }] : []),
    { href: "/admin/offers", icon: Tag, title: t("hub.offersTitle"), body: t("hub.offersBody") },
    { href: "/admin/settings?section=invoice", icon: FileText, title: t("hub.documentsTitle"), body: t("hub.documentsBody") },
    { href: "/admin/settings?section=watermark", icon: Sliders, title: t("hub.watermarkTitle"), body: t("hub.watermarkBody") }
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("title")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {serverView ? (
              <Badge tone="neutral">v{serverView.publishedVersion}</Badge>
            ) : null}
            {hasUnsavedEdits ? (
              <Badge tone="warning">{t("status.unsaved")}</Badge>
            ) : hasServerDraft ? (
              <Badge tone="brand">{t("status.draft")}</Badge>
            ) : (
              <Badge tone="success">{t("status.live")}</Badge>
            )}
            <MediaLibrary />
            <Button size="sm" variant="outline" iconStart={History} onClick={() => setHistoryOpen(true)}>
              {t("actions.history")}
            </Button>
            {(hasUnsavedEdits || hasServerDraft) ? (
              <Button size="sm" variant="ghost" iconStart={Undo2} disabled={busy} onClick={() => setDiscardOpen(true)}>
                {t("actions.discard")}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              iconStart={Save}
              loading={busy}
              disabled={!hasUnsavedEdits}
              onClick={() => void handleSaveDraft()}
            >
              {t("actions.saveDraft")}
            </Button>
            <Button
              size="sm"
              variant="primary"
              iconStart={Send}
              loading={busy}
              disabled={!hasUnsavedEdits && !hasServerDraft}
              onClick={() => setPublishOpen(true)}
            >
              {t("actions.publish")}
            </Button>
          </div>
        }
      />

      <div role="group" aria-label={t("tabs.label")} className="grid grid-cols-2 gap-1.5 rounded-2xl bg-surface p-2 shadow-xs ring-1 ring-border sm:grid-cols-3 xl:grid-cols-6">
            {tabItems.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={tab === item.key}
                disabled={busy}
                onClick={() => { setTab(item.key); setPreviewOnly(false); }}
                className={cx(
                  "flex min-h-11 items-center justify-center gap-2 rounded-xl px-2 py-2 text-small font-semibold motion-safe:transition-colors",
                  tab === item.key
                    ? "bg-primary text-on-primary shadow-xs"
                    : "text-text-2 hover:bg-surface-2 hover:text-text"
                )}
              >
                <item.icon className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden />
                {item.label}
              </button>
            ))}
          </div>

      {tab === "campaigns" ? (
        <section className="flex min-w-0 flex-col gap-4">
          <p className="m-0 rounded-xl bg-surface-2 p-3 text-small text-text-2">{t("campaignsHint")}</p>
          <Campaigns embedded onChanged={() => setPreviewTick(tick => tick + 1)} />
        </section>
      ) : (
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[440px_minmax(0,1fr)]">
        <Button className="xl:hidden" variant="outline" iconStart={previewOnly ? Sliders : Eye}
          onClick={() => { if (!previewOnly) setViewport("mobile"); setPreviewOnly(!previewOnly); }}>
          {t(previewOnly ? "editPage" : "showPreview")}
        </Button>
        <section inert={busy} className={cx("flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-surface p-3 shadow-xs sm:p-4", previewOnly && "max-xl:hidden")}>
          {tab === "homepage" ? (
            <div className="flex flex-col gap-4">
              <div className="grid gap-3 rounded-md border border-border bg-surface-2/60 p-3 sm:grid-cols-2">
                <Select
                  label={t("homepage.heroLayout")}
                  value={layout.homepage.heroLayout}
                  onChange={(event) =>
                    setLayout((cur) => ({ ...cur, homepage: { ...cur.homepage, heroLayout: event.target.value as HeroLayoutMode } }))
                  }
                >
                  <option value="split">{t("homepage.heroLayouts.split")}</option>
                  <option value="fullSlider">{t("homepage.heroLayouts.fullSlider")}</option>
                  <option value="static">{t("homepage.heroLayouts.static")}</option>
                  <option value="collage">{t("homepage.heroLayouts.collage")}</option>
                </Select>
                <Select
                  label={t("homepage.mobileHeroLayout")}
                  value={layout.homepage.mobileHeroLayout}
                  onChange={(event) =>
                    setLayout((cur) => ({ ...cur, homepage: { ...cur.homepage, mobileHeroLayout: event.target.value as MobileHeroLayoutMode } }))
                  }
                >
                  <option value="inherit">{t("homepage.mobileHeroLayouts.inherit")}</option>
                  <option value="fullSlider">{t("homepage.mobileHeroLayouts.fullSlider")}</option>
                  <option value="static">{t("homepage.mobileHeroLayouts.static")}</option>
                </Select>
                <Select
                  label={t("homepage.stripDesktopCols")}
                  value={String(layout.homepage.stripColumnsDesktop)}
                  onChange={(event) =>
                    setLayout((cur) => ({ ...cur, homepage: { ...cur.homepage, stripColumnsDesktop: Number(event.target.value) } }))
                  }
                >
                  {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
                <Select
                  label={t("homepage.stripMobileCols")}
                  value={String(layout.homepage.stripColumnsMobile)}
                  onChange={(event) =>
                    setLayout((cur) => ({ ...cur, homepage: { ...cur.homepage, stripColumnsMobile: Number(event.target.value) } }))
                  }
                >
                  {[1, 2].map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
              </div>

              <BannerRowEditor rows={layout.homepage.bannerRows}
                change={bannerRows => setLayout(cur => ({ ...cur, homepage: { ...cur.homepage, bannerRows } }))}
                manage={() => setTab("campaigns")} />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="size-4 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <h2 className="m-0 font-display text-h4 font-bold text-text">{t("homepage.sectionsTitle")}</h2>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  iconStart={Plus}
                  disabled={customSectionCount >= MAX_CUSTOM_SECTIONS}
                  onClick={handleAddSection}
                >
                  {t("homepage.addSection")}
                </Button>
              </div>

              <DragSort
                onMove={(active, over) => updateSections(moveItemById(layout.homepage.sections, (s) => s.id, active, over))}
              >
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {layout.homepage.sections.map((section, index) => {
                    const expanded = expandedId === section.id;
                    return (
                      <DragItem
                        key={section.id}
                        id={section.id}
                        handle
                        label={t("homepage.dragSection", { name: sectionLabel(section) })}
                        onStep={(delta) => updateSections(stepItem(layout.homepage.sections, index, delta))}
                        className="flex flex-col rounded-md border border-border bg-surface p-2.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setExpandedId(expanded ? null : section.id)}
                            className="flex min-w-0 flex-1 items-center gap-2 text-start"
                          >
                            <span className={cx("truncate text-small font-semibold", !section.visible && !section.mobileVisible ? "text-text-3 line-through" : "text-text")}>
                              {sectionLabel(section)}
                            </span>
                            {section.type === "productCollection" ? (
                              <Badge tone="brand">{t("homepage.customBadge")}</Badge>
                            ) : null}
                          </button>

                          <div className="flex shrink-0 items-center gap-0.5">
                            <IconButton
                              size="sm"
                              variant={section.visible ? "ghost" : "outline"}
                              icon={section.visible ? Monitor : EyeOff}
                              label={t("section.toggleDesktop")}
                              onClick={() => updateSections(patchSection(layout.homepage.sections, section.id, { visible: !section.visible }))}
                              className={section.visible ? "text-link" : "text-text-3"}
                            />
                            <IconButton
                              size="sm"
                              variant={section.mobileVisible ? "ghost" : "outline"}
                              icon={section.mobileVisible ? Smartphone : EyeOff}
                              label={t("section.toggleMobile")}
                              onClick={() => updateSections(patchSection(layout.homepage.sections, section.id, { mobileVisible: !section.mobileVisible }))}
                              className={section.mobileVisible ? "text-link" : "text-text-3"}
                            />
                            <IconButton
                              size="sm"
                              variant="ghost"
                              icon={ArrowUp}
                              disabled={index === 0}
                              label={t("actions.moveUp")}
                              onClick={() => updateSections(stepItem(layout.homepage.sections, index, -1))}
                            />
                            <IconButton
                              size="sm"
                              variant="ghost"
                              icon={ArrowDown}
                              disabled={index === layout.homepage.sections.length - 1}
                              label={t("actions.moveDown")}
                              onClick={() => updateSections(stepItem(layout.homepage.sections, index, 1))}
                            />
                            <IconButton
                              size="sm"
                              variant="ghost"
                              icon={expanded ? ChevronUp : ChevronDown}
                              label={expanded ? t("actions.collapse") : t("actions.expand")}
                              onClick={() => setExpandedId(expanded ? null : section.id)}
                            />
                          </div>
                        </div>

                        {expanded ? (
                          <SectionInspector
                            section={section}
                            categories={categories}
                            onChange={(patch) => updateSections(patchSection(layout.homepage.sections, section.id, patch))}
                            onDelete={
                              section.type === "productCollection"
                                ? () => {
                                    updateSections(removeCustomSection(layout.homepage.sections, section.id));
                                    setExpandedId(null);
                                  }
                                : undefined
                            }
                          />
                        ) : null}
                      </DragItem>
                    );
                  })}
                </ul>
              </DragSort>
            </div>
          ) : null}

          {tab === "header" ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2.5 rounded-md border border-border bg-surface-2/60 p-3">
                <CheckField
                  label={t("header.showTopBar")}
                  checked={layout.header.showTopBar}
                  onChange={(showTopBar) => setLayout((cur) => ({ ...cur, header: { ...cur.header, showTopBar } }))}
                />
                <CheckField
                  label={t("header.stickyHeader")}
                  checked={layout.header.stickyHeader}
                  onChange={(stickyHeader) => setLayout((cur) => ({ ...cur, header: { ...cur.header, stickyHeader } }))}
                />
                <CheckField
                  label={t("header.showAnnouncement")}
                  checked={layout.header.showAnnouncement}
                  onChange={(showAnnouncement) => setLayout((cur) => ({ ...cur, header: { ...cur.header, showAnnouncement } }))}
                />
                {layout.header.showAnnouncement ? (
                  <div className="grid gap-2.5 pt-1">
                    <TextField
                      label={t("header.announcementAr")}
                      dir="rtl"
                      value={layout.header.announcementTextAr ?? ""}
                      onChange={(event) => setLayout((cur) => ({ ...cur, header: { ...cur.header, announcementTextAr: event.target.value || null } }))}
                    />
                    <TextField
                      label={t("header.announcementEn")}
                      dir="ltr"
                      value={layout.header.announcementTextEn ?? ""}
                      onChange={(event) => setLayout((cur) => ({ ...cur, header: { ...cur.header, announcementTextEn: event.target.value || null } }))}
                    />
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col gap-2">
                <h2 className="m-0 font-display text-h4 font-bold text-text">{t("header.navLinksTitle")}</h2>
                <DragSort
                  onMove={(active, over) =>
                    setLayout((cur) => ({
                      ...cur,
                      header: { ...cur.header, navLinks: moveItemById(cur.header.navLinks, (l) => l.key, active, over) }
                    }))
                  }
                >
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {layout.header.navLinks.map((link, index) => (
                      <DragItem
                        key={link.key}
                        id={link.key}
                        handle
                        label={t(`header.links.${link.key}`)}
                        onStep={(delta) =>
                          setLayout((cur) => ({
                            ...cur,
                            header: { ...cur.header, navLinks: stepItem(cur.header.navLinks, index, delta) }
                          }))
                        }
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface px-2.5 py-2"
                      >
                        <span className={cx("flex-1 text-small font-semibold", link.visible ? "text-text" : "text-text-3 line-through")}>
                          {t(`header.links.${link.key}`)}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <IconButton
                            size="sm"
                            variant="ghost"
                            icon={link.visible ? Eye : EyeOff}
                            label={link.visible ? t("actions.hide") : t("actions.show")}
                            onClick={() =>
                              setLayout((cur) => ({
                                ...cur,
                                header: { ...cur.header, navLinks: toggleHeaderNavLink(cur.header.navLinks, link.key) }
                              }))
                            }
                          />
                          <IconButton
                            size="sm"
                            variant="ghost"
                            icon={ArrowUp}
                            disabled={index === 0}
                            label={t("actions.moveUp")}
                            onClick={() =>
                              setLayout((cur) => ({
                                ...cur,
                                header: { ...cur.header, navLinks: stepItem(cur.header.navLinks, index, -1) }
                              }))
                            }
                          />
                          <IconButton
                            size="sm"
                            variant="ghost"
                            icon={ArrowDown}
                            disabled={index === layout.header.navLinks.length - 1}
                            label={t("actions.moveDown")}
                            onClick={() =>
                              setLayout((cur) => ({
                                ...cur,
                                header: { ...cur.header, navLinks: stepItem(cur.header.navLinks, index, 1) }
                              }))
                            }
                          />
                        </div>
                      </DragItem>
                    ))}
                  </ul>
                </DragSort>
              </div>
            </div>
          ) : null}

          {tab === "catalog" ? (
            <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-2/60 p-3">
              <Select
                label={t("catalog.cardVariant")}
                value={layout.catalog.cardVariant}
                onChange={(event) =>
                  setLayout((cur) => ({ ...cur, catalog: { ...cur.catalog, cardVariant: event.target.value as CatalogCardVariant } }))
                }
              >
                <option value="grid">{t("catalog.variants.grid")}</option>
                <option value="compact">{t("catalog.variants.compact")}</option>
              </Select>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  label={t("catalog.desktopColumns")}
                  value={String(layout.catalog.desktopGridColumns)}
                  onChange={(event) =>
                    setLayout((cur) => ({ ...cur, catalog: { ...cur.catalog, desktopGridColumns: Number(event.target.value) } }))
                  }
                >
                  {[3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
                <Select
                  label={t("catalog.mobileColumns")}
                  value={String(layout.catalog.mobileGridColumns)}
                  onChange={(event) =>
                    setLayout((cur) => ({ ...cur, catalog: { ...cur.catalog, mobileGridColumns: Number(event.target.value) } }))
                  }
                >
                  {[1, 2].map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
              </div>
              <CheckField
                label={t("catalog.showSpecs")}
                checked={layout.catalog.showSpecsOnCard}
                onChange={(showSpecsOnCard) => setLayout((cur) => ({ ...cur, catalog: { ...cur.catalog, showSpecsOnCard } }))}
              />
              <CheckField
                label={t("catalog.showBrand")}
                checked={layout.catalog.showBrandOnCard}
                onChange={(showBrandOnCard) => setLayout((cur) => ({ ...cur, catalog: { ...cur.catalog, showBrandOnCard } }))}
              />
              <CheckField
                label={t("catalog.showQuickView")}
                checked={layout.catalog.showQuickView}
                onChange={(showQuickView) => setLayout((cur) => ({ ...cur, catalog: { ...cur.catalog, showQuickView } }))}
              />
            </div>
          ) : null}

          {tab === "footer" ? (
            <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-2/60 p-3">
              <CheckField
                label={t("footer.showContact")}
                checked={layout.footer.showContactBlock}
                onChange={(showContactBlock) => setLayout((cur) => ({ ...cur, footer: { ...cur.footer, showContactBlock } }))}
              />
              <CheckField
                label={t("footer.showPayments")}
                checked={layout.footer.showPaymentMarks}
                onChange={(showPaymentMarks) => setLayout((cur) => ({ ...cur, footer: { ...cur.footer, showPaymentMarks } }))}
              />
              <CheckField
                label={t("footer.showSocial")}
                checked={layout.footer.showSocialLinks}
                onChange={(showSocialLinks) => setLayout((cur) => ({ ...cur, footer: { ...cur.footer, showSocialLinks } }))}
              />
              <TextField
                label={t("footer.taglineAr")}
                dir="rtl"
                value={layout.footer.taglineAr ?? ""}
                onChange={(event) => setLayout((cur) => ({ ...cur, footer: { ...cur.footer, taglineAr: event.target.value || null } }))}
              />
              <TextField
                label={t("footer.taglineEn")}
                dir="ltr"
                value={layout.footer.taglineEn ?? ""}
                onChange={(event) => setLayout((cur) => ({ ...cur, footer: { ...cur.footer, taglineEn: event.target.value || null } }))}
              />
            </div>
          ) : null}

          {tab === "hub" ? (
            <div className="grid gap-2.5">
              {hubLinks.map((card) => {
                const Icon = card.icon;
                return (
                  <Link
                    key={card.title}
                    href={card.href}
                    target={hasUnsavedEdits ? "_blank" : undefined}
                    rel="noopener"
                    className="flex items-start gap-3 rounded-md border border-border bg-surface-2/60 p-3 transition-colors duration-150 hover:border-primary hover:bg-primary-soft/30"
                  >
                    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-sm bg-surface text-link shadow-xs">
                      <Icon className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="m-0 text-small font-semibold text-text">{card.title}</p>
                      <p className="m-0 mt-0.5 text-caption text-text-2">{card.body}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : null}
        </section>

        {/* Right/End Live Multi-Viewport Preview Stage */}
        <section className={cx("flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xs xl:sticky xl:top-20", !previewOnly && "max-xl:hidden")}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2 px-4 py-2.5">
            <div className="flex max-w-full flex-wrap items-center gap-1 rounded-sm bg-surface p-0.5 ring-1 ring-border">
              {(
                [
                  { key: "mobile", icon: Smartphone, label: t("preview.mobile") },
                  { key: "tablet", icon: Tablet, label: t("preview.tablet") },
                  { key: "desktop", icon: Monitor, label: t("preview.desktop") }
                ] as const
              ).map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  aria-pressed={viewport === entry.key}
                  onClick={() => setViewport(entry.key)}
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded-xs px-2.5 py-1.5 text-caption font-semibold transition-colors",
                    viewport === entry.key ? "bg-primary text-on-primary" : "text-text-2 hover:text-text"
                  )}
                >
                  <entry.icon className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span>{entry.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-sm bg-surface p-0.5 ring-1 ring-border">
                {(["en", "ar"] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    aria-pressed={previewLocale === lang}
                    onClick={() => setPreviewLocale(lang)}
                    className={cx(
                      "rounded-xs px-2 py-1 text-caption font-semibold uppercase",
                      previewLocale === lang ? "bg-secondary text-on-secondary" : "text-text-2 hover:text-text"
                    )}
                  >
                    {lang}
                  </button>
                ))}
              </div>
              <IconButton
                size="sm"
                variant="outline"
                icon={RefreshCw}
                label={t("preview.refresh")}
                onClick={() => setPreviewTick((tick) => tick + 1)}
              />
              <a
                href={previewHref}
                target="_blank"
                rel="noopener"
                aria-label={t("preview.openNewTab")}
                className="inline-flex h-9 items-center gap-1 rounded-sm border border-border bg-surface px-2.5 text-caption font-semibold text-text-2 hover:text-text"
              >
                <ExternalLink className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
              </a>
            </div>
          </div>

          {hasUnsavedEdits ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-warning/30 bg-warning-soft px-4 py-2 text-caption text-warning-ink">
              <span>{t("preview.saveHint")}</span>
              <Button size="sm" variant="outline" loading={busy} onClick={() => void handleSaveDraft()}>
                {t("actions.updatePreview")}
              </Button>
            </div>
          ) : null}

          <PreviewFrame viewport={viewport} href={previewHref} title={t("preview.frameTitle")} />
        </section>
      </div>

      )}
      {/* Conscious Publish Modal */}
      <Dialog open={publishOpen} onClose={() => setPublishOpen(false)} title={t("publishDialog.title")}>
        <div className="flex flex-col gap-4">
          <p className="m-0 text-body text-text-2">{t("publishDialog.body")}</p>
          <TextField
            label={t("publishDialog.noteLabel")}
            placeholder={t("publishDialog.notePlaceholder")}
            value={publishNote}
            onChange={(event) => setPublishNote(event.target.value)}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setPublishOpen(false)}>
              {t("actions.cancel")}
            </Button>
            <Button variant="primary" iconStart={Check} loading={busy} onClick={() => void handlePublish()}>
              {t("publishDialog.confirm")}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Revision History & Rollback Drawer */}
      <Drawer open={historyOpen} onClose={() => setHistoryOpen(false)} title={t("history.title")} side="end">
        <div className="flex flex-col gap-3">
          <p className="m-0 text-small text-text-2">{t("history.subtitle")}</p>
          {(serverView?.revisions.length ?? 0) === 0 ? (
            <p className="m-0 rounded-md border border-dashed border-border p-4 text-center text-small text-text-3">
              {t("history.empty")}
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {serverView?.revisions.map((rev) => {
                const isCurrent = rev.versionNumber === serverView.publishedVersion;
                return (
                  <li key={rev.id} className="flex items-start justify-between gap-3 rounded-md border border-border bg-surface-2/60 p-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-price text-small font-bold text-text">v{rev.versionNumber}</span>
                        {isCurrent ? <Badge tone="success">{t("history.current")}</Badge> : null}
                      </div>
                      {rev.note ? <p className="m-0 mt-1 text-small text-text">{rev.note}</p> : null}
                      <p className="m-0 mt-1 text-caption text-text-3">{formatDateTime(rev.publishedAtUtc, locale)}</p>
                    </div>
                    {!isCurrent ? (
                      <Button
                        size="sm"
                        variant="outline"
                        iconStart={RotateCcw}
                        disabled={busy}
                        onClick={() => setRollbackTarget(rev)}
                      >
                        {t("history.restore")}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Drawer>

      <ConfirmDialog
        open={discardOpen}
        title={t("discardDialog.title")}
        description={t("discardDialog.body")}
        confirmLabel={t("actions.discard")}
        tone="danger"
        busy={busy}
        onClose={() => setDiscardOpen(false)}
        onConfirm={() => void handleDiscardDraft()}
      />

      <ConfirmDialog
        open={rollbackTarget !== null}
        title={t("rollbackDialog.title", { version: rollbackTarget?.versionNumber ?? 1 })}
        description={t("rollbackDialog.body")}
        confirmLabel={t("history.restore")}
        tone="primary"
        busy={busy}
        onClose={() => setRollbackTarget(null)}
        onConfirm={() => void handleRollback()}
      />
    </div>
  );
}
