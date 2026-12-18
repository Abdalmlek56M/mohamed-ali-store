"use client";

import { Crop, Crosshair, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Select } from "@/components/ds/Select";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { Dialog } from "../kit/Dialog";
import {
  BANNER_SIZE_GUIDE,
  clampFocal,
  evaluateBannerImageFit,
  type BannerPlacement,
  type BannerTargetDevice
} from "./banner-rules";

export interface BannerCropResult {
  file: File;
  focalX: number;
  focalY: number;
}

interface BannerCropModalProps {
  open: boolean;
  file: File | null;
  placement: BannerPlacement;
  target: BannerTargetDevice;
  initialFocalX: number;
  initialFocalY: number;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (result: BannerCropResult) => Promise<void> | void;
}

/**
 * Interactive Banner Crop & Focal-Point Studio:
 * shows recommended pixel dimensions, warns on low-res or mismatched aspect ratio, lets staff crop
 * to exact placement ratio (or keep original), zoom, and click to set the focal point before upload.
 */
export function BannerCropModal({
  open,
  file,
  placement,
  target,
  initialFocalX,
  initialFocalY,
  busy = false,
  onClose,
  onConfirm
}: BannerCropModalProps) {
  const t = useTranslations("admin.banners.crop");
  const spec = BANNER_SIZE_GUIDE[placement][target];
  const objectUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [cropMode, setCropMode] = useState<"recommended" | "original">("recommended");
  const [zoom, setZoom] = useState(1);
  const [focalX, setFocalX] = useState(() => clampFocal(initialFocalX));
  const [focalY, setFocalY] = useState(() => clampFocal(initialFocalY));
  const [exporting, setExporting] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!objectUrl) return;
    return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  const fit = natural ? evaluateBannerImageFit(natural.w, natural.h, placement, target) : null;

  function pickFocal(event: MouseEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    setFocalX(clampFocal(((event.clientX - box.left) / box.width) * 100));
    setFocalY(clampFocal(((event.clientY - box.top) / box.height) * 100));
  }

  async function handleConfirm() {
    if (!file) return;
    if (cropMode === "original" && zoom === 1) {
      await onConfirm({ file, focalX, focalY });
      return;
    }

    const img = imgRef.current;
    if (!img || !natural) {
      await onConfirm({ file, focalX, focalY });
      return;
    }

    setExporting(true);
    try {
      const targetW = Math.min(spec.width, Math.max(natural.w, spec.width));
      const targetH = Math.round(targetW * (spec.height / spec.width));
      const outW = Math.min(spec.width, 1920);
      const outH = Math.round(outW * (spec.height / spec.width));
      const desiredRatio = outW / outH;
      const srcRatio = natural.w / natural.h;

      let cropW = natural.w;
      let cropH = natural.h;
      if (srcRatio > desiredRatio) {
        cropW = natural.h * desiredRatio;
      } else {
        cropH = natural.w / desiredRatio;
      }
      cropW = cropW / zoom;
      cropH = cropH / zoom;

      const centerX = (focalX / 100) * natural.w;
      const centerY = (focalY / 100) * natural.h;
      const sx = Math.max(0, Math.min(natural.w - cropW, centerX - cropW / 2));
      const sy = Math.max(0, Math.min(natural.h - cropH, centerY - cropH / 2));

      const canvas = document.createElement("canvas");
      canvas.width = Math.min(targetW, outW);
      canvas.height = Math.min(targetH, outH);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        await onConfirm({ file, focalX, focalY });
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
      if (!blob) {
        await onConfirm({ file, focalX, focalY });
        return;
      }
      const croppedFile = new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
      await onConfirm({ file: croppedFile, focalX: 50, focalY: 50 });
    } finally {
      setExporting(false);
    }
  }

  return (
    <Dialog open={open && file !== null} onClose={onClose} title={t("title")} wide>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-small">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">{t(`targets.${target}`)}</Badge>
            <span className="text-text-2">
              {t("recommended")}: <strong dir="ltr" className="font-mono text-text">{spec.label}</strong>
            </span>
          </div>
          {natural ? (
            <span dir="ltr" className="font-mono text-caption text-text-3">
              {natural.w}×{natural.h} px
            </span>
          ) : null}
        </div>

        {fit && fit.status === "small" ? (
          <Alert tone="warning">{t("warningSmall", { recommended: spec.label })}</Alert>
        ) : null}
        {fit && fit.status === "ratioMismatch" ? (
          <Alert tone="info">{t("warningRatio", { recommended: spec.label })}</Alert>
        ) : null}

        {objectUrl ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-caption text-text-2">
              <span className="inline-flex items-center gap-1.5">
                <Crosshair className="size-3.5 text-link" strokeWidth={ICON_STROKE} aria-hidden="true" />
                {t("clickHint")}
              </span>
              <span dir="ltr" className="font-mono">{focalX}%, {focalY}%</span>
            </div>

            <button
              type="button"
              onClick={pickFocal}
              aria-label={t("pickFocal")}
              style={{ aspectRatio: cropMode === "recommended" ? `${spec.width} / ${spec.height}` : undefined }}
              className={cx(
                "relative mx-auto w-full max-w-2xl cursor-crosshair overflow-hidden rounded-xl border-2 border-primary/50 bg-surface-2",
                cropMode === "original" && "max-h-80"
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview for interactive cropping */}
              <img
                ref={imgRef}
                src={objectUrl}
                alt=""
                onLoad={(event) => {
                  const el = event.currentTarget;
                  setNatural({ w: el.naturalWidth, h: el.naturalHeight });
                }}
                style={{
                  objectPosition: `${focalX}% ${focalY}%`,
                  transform: `scale(${zoom})`,
                  transformOrigin: `${focalX}% ${focalY}%`
                }}
                className={cx("h-full w-full transition-transform duration-150", cropMode === "recommended" ? "object-cover" : "max-h-80 object-contain")}
              />
              <span
                aria-hidden="true"
                style={{ left: `${focalX}%`, top: `${focalY}%` }}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-on-primary bg-primary/80 p-1.5 shadow-md"
              />
            </button>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label={t("cropMode")}
            value={cropMode}
            onChange={(event) => setCropMode(event.target.value as "recommended" | "original")}
          >
            <option value="recommended">{t("modes.recommended", { size: spec.label })}</option>
            <option value="original">{t("modes.original")}</option>
          </Select>

          {cropMode === "recommended" ? (
            <label className="flex flex-col gap-1.5 text-small font-medium text-text">
              <span className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5">
                  <Crop className="size-3.5 text-text-3" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  {t("zoom")}
                </span>
                <span dir="ltr" className="font-mono text-caption text-text-2">{zoom.toFixed(1)}×</span>
              </span>
              <input
                type="range"
                min={1}
                max={2.4}
                step={0.1}
                value={zoom}
                onChange={(event) => setZoom(Number(event.target.value))}
                className="h-9 accent-primary"
              />
            </label>
          ) : null}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={busy || exporting}>
            {t("cancel")}
          </Button>
          <Button variant="primary" iconStart={Upload} loading={busy || exporting} onClick={() => void handleConfirm()}>
            {t("applyAndUpload")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
