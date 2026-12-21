"use client";

import {
  AlertTriangle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  ImagePlus,
  Pencil,
  RotateCw,
  Star,
  Trash2,
  X,
  ZoomIn,
  ZoomOut
} from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { TextField } from "@/components/ds/TextField";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { mediaUrl } from "@/lib/media";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { Dialog } from "../kit/Dialog";
import { DragItem, DragSort } from "../kit/DragSort";
import { toFormErrors } from "../kit/form-errors";
import { PasteImageButton } from "../kit/PasteImageButton";
import { dropOn, moveKey, sameOrder } from "../kit/reorder-rules";
import { useToast } from "../kit/Toast";
import { useImagePaste } from "../kit/use-image-paste";
import { CheckField } from "../settings/CheckField";
import { makeMain } from "./photo-order";
import {
  hashFileSha256,
  isLowResolution,
  markDuplicateFiles,
  retryFailedItems,
  summarizeUploadQueue,
  type UploadStatus
} from "./photo-upload-rules";

type Photo = Schemas["StockItemPhoto"];

interface QueueEntry {
  id: string;
  file: File;
  fileName: string;
  status: UploadStatus;
  hash: string | null;
  duplicate: boolean;
  error?: string;
}

const MAX_PARALLEL_UPLOADS = 2;

/**
 * High-speed admin media manager (designed for 30+ products/day mobile workflow):
 * multi-file upload with per-file progress & one-tap retry, SHA-256 duplicate warning, drag-to-reorder,
 * per-photo alt text & "Real Condition Photo" badge (default ON for Used items), and zoomable lightbox.
 */
export function PhotoGallery({
  photos,
  name,
  canManage,
  isUsedItem = false,
  minPhotos,
  upload: uploadPhoto,
  remove,
  reorder,
  updateMeta,
  onChanged
}: {
  photos: readonly Photo[];
  /** What the photos show (the model or build name), for the image description. */
  name: string;
  canManage: boolean;
  /** Highlights & defaults "Real Condition Photo" uploads for Used items. */
  isUsedItem?: boolean;
  /** Optional minimum number of photos required before the item is eligible for storefront publishing. */
  minPhotos?: number;
  upload: (file: File, opts?: { altText?: string; isRealConditionPhoto?: boolean }) => Promise<unknown>;
  remove: (storageKey: string) => Promise<unknown>;
  /** Saves the photos in this order (every key once); without it the order is not editable. */
  reorder?: (storageKeys: string[]) => Promise<unknown>;
  /** Updates alt text and real-condition-photo flag on one photo. */
  updateMeta?: (storageKey: string, meta: { altText?: string | null; isRealConditionPhoto?: boolean }) => Promise<unknown>;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations("admin.inventory.photos");
  const tPaste = useTranslations("admin.kit.paste");
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [markNewAsReal, setMarkNewAsReal] = useState(isUsedItem);
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [duplicatePending, setDuplicatePending] = useState<QueueEntry[]>([]);
  const [removing, setRemoving] = useState<Photo | null>(null);
  const [editingMeta, setEditingMeta] = useState<Photo | null>(null);
  const [metaAlt, setMetaAlt] = useState("");
  const [metaReal, setMetaReal] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(false);
  const [selected, setSelected] = useState(0);

  async function change(action: () => Promise<unknown>, success?: string) {
    setBusy(true);
    try {
      await action();
      await onChanged();
      if (success) toast(success);
    } catch (error) {
      toast(toFormErrors(error, t("failed")).general ?? t("failed"), "error");
      throw error;
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function runQueue(entries: QueueEntry[]) {
    if (entries.length === 0) return;
    setBusy(true);
    const pending = [...entries];
    let succeeded = 0;

    async function worker() {
      while (pending.length > 0) {
        const entry = pending.shift();
        if (!entry) break;
        setQueue((cur) => cur.map((q) => (q.id === entry.id ? { ...q, status: "uploading", error: undefined } : q)));
        try {
          await uploadPhoto(entry.file, { isRealConditionPhoto: markNewAsReal });
          succeeded++;
          setQueue((cur) => cur.map((q) => (q.id === entry.id ? { ...q, status: "done" } : q)));
        } catch (error) {
          const msg = toFormErrors(error, t("failed")).general ?? t("failed");
          setQueue((cur) => cur.map((q) => (q.id === entry.id ? { ...q, status: "failed", error: msg } : q)));
        }
      }
    }

    try {
      const workers = Array.from({ length: Math.min(MAX_PARALLEL_UPLOADS, entries.length) }, () => worker());
      await Promise.all(workers);
      if (succeeded > 0) {
        await onChanged();
        toast(t("batchDone", { count: succeeded }));
      }
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  async function handleFiles(fileList: FileList | readonly File[] | null | undefined) {
    if (!fileList || fileList.length === 0 || !canManage) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;

    const hashed = await Promise.all(
      files.map(async (file, idx) => ({
        id: `${Date.now()}-${idx}-${file.name}`,
        file,
        fileName: file.name,
        status: "queued" as const,
        hash: await hashFileSha256(file)
      }))
    );

    const existingHashes = photos.map((p) => p.contentHash ?? null);
    const checked = markDuplicateFiles(hashed, existingHashes);
    const dupes = checked.filter((c) => c.duplicate);
    const unique = checked.filter((c) => !c.duplicate);

    if (dupes.length > 0) {
      setDuplicatePending(dupes);
    }
    if (unique.length > 0) {
      setQueue((cur) => [...cur.filter((q) => q.status === "failed"), ...unique]);
      await runQueue(unique);
    }
  }

  async function handleRetryFailed() {
    const retried = retryFailedItems(queue);
    const toRun = retried.filter((q) => q.status === "queued");
    setQueue(retried);
    await runQueue(toRun);
  }

  async function uploadDuplicatesAnyway() {
    const batch = duplicatePending.map((d) => ({ ...d, duplicate: false }));
    setDuplicatePending([]);
    setQueue((cur) => [...cur.filter((q) => q.status === "failed"), ...batch]);
    await runQueue(batch);
  }

  function openMetaEditor(photo: Photo) {
    setEditingMeta(photo);
    setMetaAlt(photo.altText ?? "");
    setMetaReal(Boolean(photo.isRealConditionPhoto));
  }

  async function saveMeta() {
    if (!editingMeta || !updateMeta) return;
    await change(
      () => updateMeta(editingMeta.storageKey, { altText: metaAlt.trim(), isRealConditionPhoto: metaReal }),
      t("metaSaved")
    )
      .then(() => setEditingMeta(null))
      .catch(() => undefined);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDraggingFiles(false);
    if (!canManage || busy) return;
    if (event.dataTransfer.files?.length) {
      void handleFiles(event.dataTransfer.files);
    }
  }

  const paste = useImagePaste((file) => void handleFiles([file]), busy || !canManage);
  const keys = photos.map((photo) => photo.storageKey);
  const sortable = canManage && reorder !== undefined && photos.length > 1;
  const saveOrder = (next: string[]) =>
    reorder && !sameOrder(keys, next)
      ? change(() => reorder(next), t("reordered")).catch(() => undefined)
      : Promise.resolve();

  const summary = summarizeUploadQueue(queue);
  const lowResCount = photos.filter((p) => isLowResolution(p.width, p.height)).length;

  return (
    <div
      className={cx(
        "flex flex-col gap-4 rounded-md border bg-surface p-4 transition-colors focus-visible:outline-2 focus-visible:outline-focus",
        draggingFiles ? "border-primary bg-primary-soft/20" : "border-border"
      )}
      onDragOver={(event) => {
        if (!canManage) return;
        event.preventDefault();
        setDraggingFiles(true);
      }}
      onDragLeave={() => setDraggingFiles(false)}
      onDrop={handleDrop}
      {...(canManage ? paste : {})}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 flex items-center gap-2 font-display text-h3 font-bold text-text">
            <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-link"><Camera size={19} aria-hidden /></span>
            {t("title", { count: photos.length })}
          </h2>
          <span className="text-caption text-text-3">{t("specHint")}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {photos.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              iconStart={Eye}
              onClick={() => {
                setSelected(0);
                setPreviewZoom(false);
                setPreviewing(true);
              }}
            >
              {t("preview")}
            </Button>
          ) : null}
          {canManage ? <PasteImageButton onImage={(file) => void handleFiles([file])} disabled={busy} /> : null}
        </div>
      </div>

      {canManage && isUsedItem ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-primary/30 bg-primary-soft/30 px-3 py-2">
          <CheckField
            label={t("markRealDefault")}
            checked={markNewAsReal}
            onChange={setMarkNewAsReal}
          />
          <span className="text-caption text-text-2">{t("usedPhotoHint")}</span>
        </div>
      ) : null}

      {minPhotos !== undefined && photos.length < minPhotos ? (
        <Alert tone="warning">{t("minPhotosWarning", { min: minPhotos, current: photos.length })}</Alert>
      ) : null}

      {lowResCount > 0 ? (
        <Alert tone="info">{t("lowResWarning", { count: lowResCount })}</Alert>
      ) : null}

      {duplicatePending.length > 0 ? (
        <Alert tone="warning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{t("duplicateWarning", { count: duplicatePending.length })}</span>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setDuplicatePending([])}>
                {t("skipDuplicates")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void uploadDuplicatesAnyway()}>
                {t("uploadAnyway")}
              </Button>
            </div>
          </div>
        </Alert>
      ) : null}

      {queue.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-small">
            <span className="font-semibold text-text">
              {t("queueProgress", { done: summary.done, total: summary.total })}
            </span>
            <div className="flex items-center gap-1.5">
              {summary.failed > 0 ? (
                <Button size="sm" variant="outline" iconStart={RotateCw} disabled={busy} onClick={() => void handleRetryFailed()}>
                  {t("retryFailed", { count: summary.failed })}
                </Button>
              ) : null}
              {summary.inFlight === 0 ? (
                <IconButton size="sm" variant="ghost" icon={X} label={t("clearQueue")} onClick={() => setQueue([])} />
              ) : null}
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-3">
            <div
              style={{ width: `${summary.percent}%` }}
              className="h-full rounded-full bg-primary transition-[width] duration-200"
            />
          </div>
          <ul className="m-0 flex max-h-28 list-none flex-col gap-1 overflow-y-auto p-0 text-caption">
            {queue.map((entry) => (
              <li key={entry.id} className="flex items-center justify-between gap-2 text-text-2">
                <span className="truncate">{entry.fileName}</span>
                {entry.status === "done" ? (
                  <span className="inline-flex items-center gap-1 text-success">
                    <Check className="size-3.5" aria-hidden="true" />
                    {t("queueStates.done")}
                  </span>
                ) : entry.status === "failed" ? (
                  <span className="inline-flex items-center gap-1 text-danger">
                    <AlertTriangle className="size-3.5" aria-hidden="true" />
                    {entry.error || t("queueStates.failed")}
                  </span>
                ) : (
                  <span className="text-link">{t(`queueStates.${entry.status}`)}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <DragSort onMove={(active, over) => void saveOrder(dropOn(keys, active, over))}>
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((photo, index) => (
            <DragItem
              key={photo.storageKey}
              id={photo.storageKey}
              disabled={!sortable || busy}
              className={cx(
                "group flex flex-col overflow-hidden rounded-md border bg-surface transition-colors duration-150",
                index === 0 ? "border-primary/60 shadow-xs" : "border-border hover:border-border-strong"
              )}
            >
              <div className="relative aspect-square w-full overflow-hidden bg-photo">
                {/* eslint-disable-next-line @next/next/no-img-element -- media is served by the API through the same-origin rewrite */}
                <img
                  src={mediaUrl(photo.thumbnailStorageKey)}
                  alt={photo.altText?.trim() || t("alt", { model: name })}
                  className="h-full w-full object-contain p-2 transition-transform duration-200 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-x-1.5 top-1.5 flex items-center justify-between gap-1">
                  <span dir="ltr" className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-xs bg-bar/85 px-1.5 font-price text-[11px] font-bold text-on-bar">
                    {index + 1}
                  </span>
                  {index === 0 ? (
                    <Badge tone="brand" appearance="solid" className="max-w-[calc(100%-2rem)] truncate shadow-xs">
                      {t("main")}
                    </Badge>
                  ) : null}
                </div>
                <div className="pointer-events-none absolute inset-x-1.5 bottom-1.5 flex flex-wrap items-center justify-between gap-1">
                  {photo.isRealConditionPhoto ? (
                    <Badge tone="success" appearance="solid" icon={Camera} className="shadow-xs">
                      {t("realBadge")}
                    </Badge>
                  ) : <span />}
                  {photo.width && photo.height ? (
                    <span dir="ltr" className="rounded-xs bg-bar/75 px-1.5 py-0.5 font-mono text-[10px] text-on-bar">
                      {photo.width}×{photo.height}
                    </span>
                  ) : null}
                </div>
              </div>

              {canManage ? (
                <div className="flex items-center justify-between gap-1 border-t border-border bg-surface-2/70 px-2 py-1.5">
                  <div className="flex items-center gap-0.5">
                    {sortable ? (
                      <>
                        <IconButton
                          icon={ChevronLeft}
                          flipInRtl
                          variant="ghost"
                          size="sm"
                          label={t("earlier")}
                          disabled={busy || index === 0}
                          onClick={() => void saveOrder(moveKey(keys, index, index - 1))}
                        />
                        <IconButton
                          icon={ChevronRight}
                          flipInRtl
                          variant="ghost"
                          size="sm"
                          label={t("later")}
                          disabled={busy || index === photos.length - 1}
                          onClick={() => void saveOrder(moveKey(keys, index, index + 1))}
                        />
                        {index > 0 ? (
                          <IconButton
                            icon={Star}
                            variant="ghost"
                            size="sm"
                            label={t("makeMain")}
                            disabled={busy}
                            onClick={() => void saveOrder(makeMain(keys, photo.storageKey))}
                          />
                        ) : null}
                      </>
                    ) : null}
                    {updateMeta ? (
                      <IconButton
                        icon={Pencil}
                        variant="ghost"
                        size="sm"
                        label={t("editMeta")}
                        disabled={busy}
                        onClick={() => openMetaEditor(photo)}
                      />
                    ) : null}
                  </div>
                  <IconButton
                    icon={Trash2}
                    variant="ghost"
                    size="sm"
                    label={t("remove")}
                    disabled={busy}
                    onClick={() => setRemoving(photo)}
                    className="text-danger hover:bg-danger-soft"
                  />
                </div>
              ) : null}
            </DragItem>
          ))}

          {canManage ? (
            <li className="flex">
              <label
                aria-disabled={busy || undefined}
                className={cx(
                  "flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-border-strong bg-surface-2/50 p-4 text-center text-small font-semibold text-text-2 transition-colors duration-150 hover:border-primary hover:bg-primary-soft/40 hover:text-link",
                  busy && "pointer-events-none text-text-3"
                )}
              >
                <span className="inline-flex size-10 items-center justify-center rounded-sm bg-surface text-link shadow-xs">
                  <ImagePlus className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </span>
                <span>{t("addMulti")}</span>
                <input
                  ref={input}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  onChange={(event) => void handleFiles(event.target.files)}
                  className="sr-only"
                />
              </label>
            </li>
          ) : null}
        </ul>
      </DragSort>

      {photos.length === 0 && !canManage ? (
        <p className="m-0 text-small text-text-3">{t("empty")}</p>
      ) : null}

      <div className="flex flex-col gap-0.5 text-caption text-text-3">
        <p className="m-0">{sortable ? t("orderHint") : t("hint")}</p>
        {canManage ? <p className="m-0">{tPaste("hint")}</p> : null}
      </div>

      {/* Preview Lightbox with Zoom */}
      <Dialog open={previewing} onClose={() => setPreviewing(false)} title={t("previewTitle")} wide>
        {photos.length > 0 ? (
          <div className="mx-auto flex w-full min-w-0 max-w-lg flex-col gap-3">
            {(() => {
              const current = photos[Math.min(selected, photos.length - 1)]!;
              return (
                <>
                  <div className="relative aspect-square w-full overflow-hidden rounded-md border border-border bg-photo">
                    {/* eslint-disable-next-line @next/next/no-img-element -- media is served by the API through the same-origin rewrite */}
                    <img
                      src={mediaUrl(current.storageKey)}
                      alt={current.altText?.trim() || t("alt", { model: name })}
                      onClick={() => setPreviewZoom((z) => !z)}
                      className={cx(
                        "h-full w-full object-contain p-2 transition-transform duration-200",
                        previewZoom ? "cursor-zoom-out scale-175" : "cursor-zoom-in scale-100"
                      )}
                    />
                    <div className="absolute end-2 top-2">
                      <IconButton
                        size="sm"
                        variant="outline"
                        icon={previewZoom ? ZoomOut : ZoomIn}
                        label={previewZoom ? t("zoomOut") : t("zoomIn")}
                        onClick={() => setPreviewZoom((z) => !z)}
                        className="rounded-full bg-surface/90 shadow-xs"
                      />
                    </div>
                  </div>
                  {current.altText ? (
                    <p className="m-0 text-caption text-text-2">{current.altText}</p>
                  ) : null}
                </>
              );
            })()}
            {photos.length > 1 ? (
              <ul className="m-0 grid list-none grid-cols-4 gap-2 p-0">
                {photos.map((photo, index) => (
                  <li key={photo.storageKey}>
                    <button
                      type="button"
                      aria-label={t("photoNumber", { number: index + 1 })}
                      aria-pressed={index === Math.min(selected, photos.length - 1)}
                      onClick={() => {
                        setSelected(index);
                        setPreviewZoom(false);
                      }}
                      className={cx(
                        "block aspect-square w-full overflow-hidden rounded-sm border bg-photo",
                        index === Math.min(selected, photos.length - 1) ? "border-2 border-primary" : "border-border"
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- media is served by the API through the same-origin rewrite */}
                      <img src={mediaUrl(photo.thumbnailStorageKey)} alt="" className="h-full w-full object-contain p-1" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : <p className="m-0 text-small text-text-3">{t("empty")}</p>}
      </Dialog>

      {/* Edit Alt Text & Real Condition Photo Dialog */}
      <Dialog open={editingMeta !== null} onClose={() => setEditingMeta(null)} title={t("metaDialogTitle")}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saveMeta();
          }}
        >
          <TextField
            label={t("altFieldLabel")}
            placeholder={t("altFieldPlaceholder")}
            value={metaAlt}
            onChange={(event) => setMetaAlt(event.target.value)}
          />
          <CheckField
            label={t("realPhotoFieldLabel")}
            checked={metaReal}
            onChange={setMetaReal}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setEditingMeta(null)}>
              {t("cancel")}
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              {t("saveMeta")}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        title={t("removeTitle")}
        body={t("removeBody")}
        confirmLabel={t("remove")}
        danger
        onClose={() => setRemoving(null)}
        onConfirm={() => (removing ? change(() => remove(removing.storageKey), t("removed")) : Promise.resolve())}
      />
    </div>
  );
}
