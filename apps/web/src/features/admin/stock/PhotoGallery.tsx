"use client";

import { ChevronLeft, ChevronRight, Eye, ImagePlus, Star, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { IconButton } from "@/components/ds/IconButton";
import { ICON_STROKE } from "@/components/ds/variants";
import { mediaUrl } from "@/lib/media";
import { ConfirmDialog } from "../kit/ConfirmDialog";
import { Dialog } from "../kit/Dialog";
import { DragItem, DragSort } from "../kit/DragSort";
import { toFormErrors } from "../kit/form-errors";
import { PasteImageButton } from "../kit/PasteImageButton";
import { dropOn, moveKey, sameOrder } from "../kit/reorder-rules";
import { useToast } from "../kit/Toast";
import { useImagePaste } from "../kit/use-image-paste";
import { makeMain } from "./photo-order";

type Photo = Schemas["StockItemPhoto"];

/**
 * Modern admin media manager for a stock item or build: clean framed photo cards with a dedicated
 * footer action bar (never covering the image), primary ribbon badge, drag-to-reorder, upload tile, and preview.
 */
export function PhotoGallery({ photos, name, canManage, minPhotos, upload: uploadPhoto, remove, reorder, onChanged }: {
  photos: readonly Photo[];
  /** What the photos show (the model or build name), for the image description. */
  name: string;
  canManage: boolean;
  /** Optional minimum number of photos required before the item is eligible for storefront publishing. */
  minPhotos?: number;
  upload: (file: File) => Promise<unknown>;
  remove: (storageKey: string) => Promise<unknown>;
  /** Saves the photos in this order (every key once); without it the order is not editable. */
  reorder?: (storageKeys: string[]) => Promise<unknown>;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations("admin.inventory.photos");
  const tPaste = useTranslations("admin.kit.paste");
  const locale = useLocale();
  const isAr = locale === "ar";
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Photo | null>(null);
  const [previewing, setPreviewing] = useState(false);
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

  async function upload(file: File | undefined) {
    if (!file) return;
    await change(() => uploadPhoto(file)).catch(() => undefined);
  }

  const paste = useImagePaste((file) => void upload(file), busy || !canManage);
  const keys = photos.map((photo) => photo.storageKey);
  const sortable = canManage && reorder !== undefined && photos.length > 1;
  const saveOrder = (next: string[]) => reorder && !sameOrder(keys, next) ? change(() => reorder(next), t("reordered")).catch(() => undefined) : Promise.resolve();

  return (
    <div
      className="flex flex-col gap-4 rounded-md border border-border bg-surface p-4 focus-visible:outline-2 focus-visible:outline-focus"
      {...(canManage ? paste : {})}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <h3 className="m-0 font-display text-h4 font-bold text-text">{t("title", { count: photos.length })}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {photos.length > 0 ? (
            <Button variant="outline" size="sm" iconStart={Eye} onClick={() => { setSelected(0); setPreviewing(true); }}>
              {t("preview")}
            </Button>
          ) : null}
          {canManage ? <PasteImageButton onImage={(file) => void upload(file)} disabled={busy} /> : null}
        </div>
      </div>

      {minPhotos !== undefined && photos.length < minPhotos ? (
        <Alert tone="warning">
          {isAr
            ? `تحتاج القطعة إلى ${minPhotos} صور على الأقل لتظهر في المتجر (المرفوع حالياً ${photos.length} من ${minPhotos}).`
            : `At least ${minPhotos} photos are required for this item to appear in the store (${photos.length} of ${minPhotos} uploaded).`}
        </Alert>
      ) : null}

      <DragSort onMove={(active, over) => void saveOrder(dropOn(keys, active, over))}>
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map((photo, index) => (
            <DragItem
              key={photo.storageKey}
              id={photo.storageKey}
              disabled={!sortable || busy}
              className={`group flex flex-col overflow-hidden rounded-md border bg-surface transition-colors duration-150 ${
                index === 0 ? "border-primary/60 shadow-xs" : "border-border hover:border-border-strong"
              }`}
            >
              <div className="relative aspect-square w-full overflow-hidden bg-photo">
                {/* eslint-disable-next-line @next/next/no-img-element -- media is served by the API through the same-origin rewrite */}
                <img
                  src={mediaUrl(photo.thumbnailStorageKey)}
                  alt={t("alt", { model: name })}
                  className="h-full w-full object-contain p-2 transition-transform duration-200 group-hover:scale-105"
                />
                <div className="pointer-events-none absolute inset-x-1.5 top-1.5 flex items-center justify-between gap-1">
                  <span dir="ltr" className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-xs bg-bar/85 px-1.5 font-price text-[11px] font-bold text-on-bar">
                    {index + 1}
                  </span>
                  {index === 0 ? (
                    <Badge tone="brand" appearance="solid" className="max-w-[calc(100%-2rem)] truncate shadow-xs">{t("main")}</Badge>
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
                  </div>
                  <IconButton
                    icon={Trash2}
                    variant="ghost"
                    size="sm"
                    label={t("remove")}
                    disabled={busy}
                    onClick={() => setRemoving(photo)}
                    className="text-danger-text hover:bg-danger-soft"
                  />
                </div>
              ) : null}
            </DragItem>
          ))}

          {canManage ? (
            <li className="flex">
              <label
                aria-disabled={busy || undefined}
                className={`flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-border-strong bg-surface-2/50 p-4 text-center text-small font-semibold text-text-2 transition-colors duration-150 hover:border-primary hover:bg-primary-soft/40 hover:text-link ${
                  busy ? "pointer-events-none text-text-3" : ""
                }`}
              >
                <span className="inline-flex size-10 items-center justify-center rounded-sm bg-surface text-link shadow-xs">
                  <ImagePlus className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                </span>
                <span>{t("add")}</span>
                <input
                  ref={input}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  onChange={(event) => void upload(event.target.files?.[0])}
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

      <Dialog open={previewing} onClose={() => setPreviewing(false)} title={t("previewTitle")} wide>
        {photos.length > 0 ? (
          <div className="mx-auto flex w-full min-w-0 max-w-md flex-col gap-3">
            <div className="aspect-square w-full overflow-hidden rounded-md border border-border bg-photo">
              {/* eslint-disable-next-line @next/next/no-img-element -- media is served by the API through the same-origin rewrite */}
              <img src={mediaUrl(photos[Math.min(selected, photos.length - 1)]!.storageKey)} alt={t("alt", { model: name })} className="h-full w-full object-contain p-2" />
            </div>
            {photos.length > 1 ? (
              <ul className="m-0 grid list-none grid-cols-4 gap-2 p-0">
                {photos.map((photo, index) => (
                  <li key={photo.storageKey}>
                    <button
                      type="button"
                      aria-label={t("photoNumber", { number: index + 1 })}
                      aria-pressed={index === Math.min(selected, photos.length - 1)}
                      onClick={() => setSelected(index)}
                      className={`block aspect-square w-full overflow-hidden rounded-sm border bg-photo ${index === Math.min(selected, photos.length - 1) ? "border-2 border-primary" : "border-border"}`}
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
