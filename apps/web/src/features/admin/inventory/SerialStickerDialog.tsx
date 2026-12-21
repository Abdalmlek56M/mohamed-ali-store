"use client";

import { BRAND_STICKER, BRAND_STICKER_SHORT } from "@/lib/seo/brand";
import Image from "next/image";
import { Plus, Printer, Trash2, Wand2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { encodeCode128Auto, generateStoreSerialCode } from "@/lib/barcode-code128";
import { normalizeScannedSerial } from "@/lib/serial-scanner-rules";
import { Dialog } from "../kit/Dialog";
import {
  sealSvg,
  canPrintStickers,
  buildQrSvgData,
  buildStickerPrintHtml,
  expandStickers,
  STICKER_SIZES,
  type StickerCodeType,
  type StickerEntry,
  type StickerMediaKey,
  type StickerSizeKey
} from "./serial-sticker-rules";

interface SerialStickerDialogProps {
  /** Optional pre-populated serial rows (e.g. units of a stock item). */
  initialEntries?: readonly StickerEntry[];
  /** Optional store code (e.g. MA-0042) used when clicking Auto-Generate. */
  defaultCode?: string | null;
  /** Optional model name shown on Standard 40x20mm labels. */
  defaultModelName?: string | null;
  onClose: () => void;
}

interface RowState extends StickerEntry {
  id: string;
}

let rowSeq = 0;
const nextRowId = () => `stk-${++rowSeq}`;

/** Prints an HTML document cleanly via a temporary hidden iframe (no popup blockers). */
function printHtmlDocument(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const win = iframe.contentWindow;
  window.setTimeout(() => {
    try {
      win.focus();
      win.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  }, 150);
}

/** Crisp SVG preview of a single sticker scaled cleanly in the modal (no crispEdges bar fusion). */
function StickerPreview({
  serial,
  code,
  modelName,
  sizeKey,
  codeType
}: {
  serial: string;
  code?: string | null;
  modelName?: string | null;
  sizeKey: StickerSizeKey;
  codeType: StickerCodeType;
}) {
  const encoded = useMemo(() => (codeType === "code128" ? encodeCode128Auto(serial) : null), [serial, codeType]);
  const qrData = useMemo(() => (codeType === "qr" ? buildQrSvgData(serial) : null), [serial, codeType]);
  const spec = STICKER_SIZES[sizeKey];
  const header = sizeKey === "small" ? BRAND_STICKER_SHORT : BRAND_STICKER;
  const meta = spec.showModelLine ? [code, modelName].filter(Boolean).join(" · ").slice(0, 32) : "";

  if (sizeKey === "seal") {
    return <Image unoptimized src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sealSvg(serial))}`} width={225} height={120}
      className="h-auto max-w-full rounded-xl shadow-xs" alt={serial.slice(-6)} />;
  }

  if (codeType === "qr") {
    return (
      <div
        dir="ltr"
        className={cx(
          "flex items-center gap-2 overflow-hidden rounded-lg border border-dashed border-border-strong bg-white px-2 py-1.5 text-black shadow-xs",
          sizeKey === "small" ? "h-[84px] w-[154px]" : "h-[104px] w-[220px]"
        )}
      >
        {qrData ? (
          <svg
            viewBox={`0 0 ${qrData.viewBoxSize} ${qrData.viewBoxSize}`}
            shapeRendering="geometricPrecision"
            className={cx("shrink-0", sizeKey === "small" ? "size-[68px]" : "size-[84px]")}
            aria-hidden="true"
          >
            <rect width={qrData.viewBoxSize} height={qrData.viewBoxSize} fill="#ffffff" />
            <path d={qrData.path} fill="#000000" />
          </svg>
        ) : (
          <span className="text-[10px] text-text-3">ASCII only</span>
        )}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-start">
          <span className="w-full truncate font-sans text-[9px] font-extrabold tracking-wider text-black">{header}</span>
          <span className="w-full break-all font-mono text-[10px] font-bold leading-tight text-black">{serial || "—"}</span>
          {meta ? <span className="w-full truncate font-sans text-[8px] font-semibold text-black/75">{meta}</span> : null}
        </div>
      </div>
    );
  }

  return (
    <div
      dir="ltr"
      className={cx(
        "flex flex-col items-center justify-between overflow-hidden rounded-lg border border-dashed border-border-strong bg-white px-3 py-1.5 text-black shadow-xs",
        sizeKey === "small" ? "h-[88px] w-[220px]" : "h-[104px] w-[264px]"
      )}
    >
      <div className="w-full truncate text-center font-sans text-[9px] font-extrabold tracking-wider text-black">
        {header}
        {meta ? <span className="font-semibold"> · {meta}</span> : null}
      </div>
      {encoded ? (
        <svg
          viewBox={`0 0 ${encoded.totalModules} 40`}
          preserveAspectRatio="none"
          shapeRendering="geometricPrecision"
          className={cx("w-full", sizeKey === "small" ? "h-9" : "h-11")}
          aria-hidden="true"
        >
          <rect width={encoded.totalModules} height={40} fill="#ffffff" />
          {encoded.bars.map((bar, idx) => (
            <rect key={idx} x={bar.x} y={0} width={bar.width} height={40} fill="#000000" />
          ))}
        </svg>
      ) : (
        <span className="text-[10px] text-text-3">ASCII only</span>
      )}
      <div className="w-full truncate text-center font-mono text-[10px] font-bold tracking-wide text-black">
        {encoded?.value ?? "—"}
      </div>
    </div>
  );
}

/**
 * Online Serial Sticker Generator & Printer:
 * - 15×8 mm visual screw seal plus 25×15 and 40×20 mm scannable inventory labels.
 * - Supports both Thermal Barcode Roll Printers and standard A4 Adhesive Sticker Sheets.
 * - Accepts manual/scanned serials OR 1-click auto-generated store codes (`MA-xxxx-01` / `MAS-YYMMDD-XXXX`).
 */
export function SerialStickerDialog({ initialEntries, defaultCode, defaultModelName, onClose }: SerialStickerDialogProps) {
  const t = useTranslations("admin.inventory.stickers");
  const [sizeKey, setSizeKey] = useState<StickerSizeKey>("small");
  const [codeType, setCodeType] = useState<StickerCodeType>("qr");
  const [media, setMedia] = useState<StickerMediaKey>("thermal");
  const [rows, setRows] = useState<RowState[]>(() => {
    if (initialEntries && initialEntries.length > 0) {
      return initialEntries.map((entry) => ({ ...entry, id: nextRowId() }));
    }
    return [
      {
        id: nextRowId(),
        serial: generateStoreSerialCode(defaultCode, 1),
        code: defaultCode ?? null,
        modelName: defaultModelName ?? null,
        copies: 1
      }
    ];
  });

  const fromStock = !!initialEntries?.length;
  const missing = fromStock && rows.some(row => !row.serial.trim());
  const valid = canPrintStickers(rows, sizeKey);
  const expanded = useMemo(() => valid ? expandStickers(rows, sizeKey) : [], [rows, sizeKey, valid]);
  const preview = expanded[0];

  function updateRow(id: string, patch: Partial<RowState>) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function addRow(serial?: string) {
    setRows((current) => [
      ...current,
      {
        id: nextRowId(),
        serial: serial ?? generateStoreSerialCode(defaultCode, current.length + 1),
        code: defaultCode ?? null,
        modelName: defaultModelName ?? null,
        copies: 1
      }
    ]);
  }

  function removeRow(id: string) {
    setRows((current) => (current.length > 1 ? current.filter((row) => row.id !== id) : current));
  }

  function handleSizeChange(next: StickerSizeKey) {
    setSizeKey(next);
    setCodeType(next === "small" ? "qr" : "code128");
  }

  function handlePrint() {
    if (!valid) return;
    const html = buildStickerPrintHtml(expanded, sizeKey, media, codeType);
    if (html) printHtmlDocument(html);
  }

  return (
    <Dialog
      wide
      open
      onClose={onClose}
      title={t("title")}
    >
      <div className="flex flex-col gap-4">
        {/* Size & Print Media Selectors */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span className="text-small font-bold text-text">
              {t("size")}
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(["small", "standard", "seal"] as const).map((key) => {
                const active = sizeKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSizeChange(key)}
                    className={cx(
                      "flex flex-col items-start gap-0.5 last:col-span-2 rounded-xl border px-3 py-2 text-start transition-colors duration-150 motion-reduce:transition-none",
                      active
                        ? "border-primary bg-primary-soft/75 text-link shadow-xs"
                        : "border-border bg-surface text-text-2 hover:bg-surface-2"
                    )}
                  >
                    <span className="text-small font-bold">
                      {t(key)}
                    </span>
                    <span dir="ltr" className="font-price text-[11px] opacity-80">
                      {STICKER_SIZES[key].widthMm} × {STICKER_SIZES[key].heightMm} mm
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-small font-bold text-text">
              {t("media")}
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(["thermal", "a4"] as const).map((key) => {
                const active = media === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMedia(key)}
                    className={cx(
                      "flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2 text-start transition-colors duration-150 motion-reduce:transition-none",
                      active
                        ? "border-primary bg-primary-soft/75 text-link shadow-xs"
                        : "border-border bg-surface text-text-2 hover:bg-surface-2"
                    )}
                  >
                    <span className="text-small font-bold">
                      {key === "thermal"
                        ? t("roll")
                        : t("sheet")}
                    </span>
                    <span className="text-[11px] opacity-80">
                      {key === "thermal"
                        ? t("single")
                        : t("grid")}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {sizeKey === "seal" ? (
          <p className="m-0 rounded-xl bg-primary-soft p-3 text-small leading-relaxed text-text">{t("sealHint")}</p>
        ) : (
        <div className="flex flex-col gap-1.5">
          <span className="text-small font-bold text-text">
            {t("format")}
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(["qr", "code128"] as const).map((kind) => {
              const active = codeType === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCodeType(kind)}
                  className={cx(
                    "flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2 text-start transition-colors duration-150 motion-reduce:transition-none",
                    active
                      ? "border-primary bg-primary-soft/75 text-link shadow-xs"
                      : "border-border bg-surface text-text-2 hover:bg-surface-2"
                  )}
                >
                  <span className="text-small font-bold">
                    {kind === "qr"
                      ? t("qr")
                      : t("linear")}
                  </span>
                  <span className="text-[11px] opacity-80">
                    {kind === "qr"
                      ? t("qrHint")
                      : t("linearHint")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        )}
        {/* Live Barcode Sticker Preview */}
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-surface-2/80 p-4">
          <span className="text-caption font-medium text-text-3">
            {t("preview")}
          </span>
          {preview ? <StickerPreview
            serial={preview.serial}
            code={preview.code}
            modelName={preview.modelName}
            sizeKey={sizeKey}
            codeType={codeType}
          /> : <span role="alert" className="text-small text-danger">{t(missing ? "noSerial" : sizeKey === "seal" ? "invalidSeal" : "invalid")}</span>}
          {sizeKey === "seal" && <span className="text-center text-caption text-text-2">{t("sealRef")}</span>}
          {!fromStock && <span className="text-center text-caption text-text-2">{t("unsaved")}</span>}
        </div>

        {/* Editable / Scannable Serial Rows */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-small font-bold text-text">
              {t("serials", { count: expanded.length })}
            </span>
            {!fromStock && <div className="flex items-center gap-1.5">
              <BarcodeScanButton
                continuous
                onScan={(code) => addRow(code)}
                label={t("scan")}
              />
              <Button type="button" variant="outline" size="sm" iconStart={Plus} onClick={() => addRow()}>
                {t("add")}
              </Button>
            </div>}
          </div>

          <ul className="m-0 flex max-h-56 list-none flex-col gap-2 overflow-y-auto p-0 pe-1">
            {rows.map((row, idx) => (
              <li key={row.id} className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface p-2">
                <span className="w-6 text-center font-price text-caption font-bold text-text-3">#{idx + 1}</span>
                <input
                  type="text"
                  dir="ltr"
                  readOnly={fromStock}
                  value={row.serial}
                  onChange={(e) => updateRow(row.id, { serial: normalizeScannedSerial(e.target.value) })}
                  placeholder={fromStock ? "—" : "MA-0042-01"}
                  aria-label={t("row", { index: idx + 1 })}
                  className="h-11 min-w-28 flex-1 rounded-lg border border-border bg-bg px-2.5 font-mono text-small text-text focus:border-primary focus:outline-none"
                />
                {!fromStock && <button
                  type="button"
                  title={t("generate")}
                  aria-label={t("generate")}
                  onClick={() => updateRow(row.id, { serial: generateStoreSerialCode(row.code ?? defaultCode, idx + 1) })}
                  className="inline-flex h-11 items-center gap-1 rounded-lg border border-border bg-surface-2 px-2 text-small font-bold text-text transition-colors hover:border-primary hover:text-link"
                >
                  <Wand2 className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <span className="hidden sm:inline">{t("auto")}</span>
                </button>}
                <input
                  type="number"
                  min={1}
                  max={100}
                  dir="ltr"
                  value={row.copies}
                  onChange={(e) => updateRow(row.id, { copies: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })}
                  aria-label={t("copies")}
                  title={t("copies")}
                  className="h-11 w-14 rounded-lg border border-border bg-bg px-2 text-center font-price text-small text-text focus:border-primary focus:outline-none"
                />
                {rows.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removeRow(row.id)}
                    aria-label={t("remove")}
                    className="inline-flex size-11 items-center justify-center rounded-lg text-text-3 transition-colors hover:bg-danger-soft hover:text-danger"
                  >
                    <Trash2 className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("close")}
          </Button>
          <Button
            type="button"
            variant="primary"
            iconStart={Printer}
            disabled={!valid}
            onClick={handlePrint}
          >
            {t("print", { count: expanded.length })}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
