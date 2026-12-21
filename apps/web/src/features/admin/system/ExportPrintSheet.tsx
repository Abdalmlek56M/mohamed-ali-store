"use client";

import { BRAND_NAME } from "@/lib/seo/brand";
import { Columns3, FileText, Printer, RotateCw, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useMessages, useTranslations } from "next-intl";
import { BrandLogo } from "@/components/ds/BrandLogo";
import { Button } from "@/components/ds/Button";
import { formatDateTimeFull, formatEgp } from "@/lib/format";
import {
  columnKey,
  computeSheetTotals,
  defaultVisibleColumnIndices,
  displayCell,
  isNumeric,
  printColumnKind,
  statusBadgeTone,
  type ExportSheet,
  type PrintStatusTone
} from "./export-sheet";
import type { ExportDataset } from "./system-rules.ts";

export interface ReportKpi {
  label: string;
  value: string;
  tone?: "default" | "success" | "warning" | "danger";
}

export interface ExportPrintSheetProps {
  dataset?: ExportDataset | "stocktake" | "custom";
  sheet: ExportSheet;
  title: string;
  /** "From … to …", session code, or the last-30-days note when no range was picked. */
  range: string;
  generatedAtUtc: string;
  /** Optional explicit executive KPIs; when omitted, smart KPIs are automatically computed from the sheet. */
  kpis?: ReportKpi[];
  /** Default orientation (defaults to landscape for wide multi-column tables). */
  defaultOrientation?: "landscape" | "portrait";
  /** Called when the user closes the preview modal. */
  onDone: () => void;
}

const BADGE_CLASSES: Record<PrintStatusTone, string> = {
  success: "border-[#0f7a3d]/30 bg-[#e7f7ee] text-[#0f7a3d]",
  warning: "border-[#985a00]/30 bg-[#fff4e0] text-[#985a00]",
  danger: "border-[#c42331]/30 bg-[#fdecee] text-[#c42331]",
  info: "border-[#0A74E0]/30 bg-[#EAF4FF] text-[#075BB3]",
  neutral: "border-[#D8DFE8] bg-[#F4F6F9] text-[#354357]"
};

const KPI_ACCENT: Record<NonNullable<ReportKpi["tone"]>, string> = {
  default: "border-s-[#0A74E0]",
  success: "border-s-[#0f7a3d]",
  warning: "border-s-[#985a00]",
  danger: "border-s-[#c42331]"
};

/**
 * Executive A4 PDF Report & Live Print Preview:
 * - Renders a pristine white-paper branded Mohamed Ali Computer Store document inside a live preview modal.
 * - Includes Navy #0A1422 letterhead with Logo, Brand Blue accent bar, Executive KPI cards, zebra-striped table
 *   with repeating headers, color-coded status pills, automatic numeric totals row, and official signature footer.
 * - Clicking "Print / Save PDF" prints ONLY this exact sheet (`[data-print-export]`), completely free of admin chrome.
 */
export function ExportPrintSheet({
  dataset = "custom",
  sheet,
  title,
  range,
  generatedAtUtc,
  kpis,
  defaultOrientation,
  onDone
}: ExportPrintSheetProps) {
  const t = useTranslations("admin.system.export.pdf");
  const tr = useTranslations("admin.reports");
  const locale = useLocale();
  const isAr = locale === "ar";
  const [orientation, setOrientation] = useState<"landscape" | "portrait">(
    defaultOrientation ?? (sheet.columns.length > 5 ? "landscape" : "portrait")
  );
  const [visibleIndices, setVisibleIndices] = useState<number[]>(() =>
    defaultVisibleColumnIndices(dataset, sheet.columns)
  );
  const [columnsOpen, setColumnsOpen] = useState(false);

  const visibleColumns = useMemo(
    () => visibleIndices.map((colIndex) => ({ colIndex, name: sheet.columns[colIndex] ?? "", kind: printColumnKind(sheet.columns[colIndex] ?? "") })),
    [visibleIndices, sheet.columns]
  );

  function toggleColumn(colIndex: number) {
    setVisibleIndices((prev) => {
      if (prev.includes(colIndex)) {
        return prev.length <= 1 ? prev : prev.filter((item) => item !== colIndex);
      }
      return [...prev, colIndex].sort((a, b) => a - b);
    });
  }

  const words = { yes: t("yes"), no: t("no") };
  const messages = useMessages();
  const names = useMemo<Record<string, string | undefined>>(
    () => (messages.admin?.system?.export?.pdf?.columns as Record<string, string | undefined> | undefined) ?? {},
    [messages]
  );
  const label = (column: string) => names[columnKey(column)] ?? column;

  const orders = messages.admin.orders;
  const extraOrderLabels: Record<string, string> = isAr
    ? { PartiallyPaid: "مدفوع جزئياً", BankTransfer: "تحويل بنكي" }
    : { PartiallyPaid: "Partially Paid", BankTransfer: "Bank Transfer" };
  const values: Record<string, string | undefined> =
    dataset === "orders"
      ? { ...extraOrderLabels, ...orders.channels, ...orders.statuses, ...orders.paymentStatuses, ...orders.methods, ...orders.fulfillmentKinds }
      : {};

  const cellText = (value: string) => values[value] ?? displayCell(value, locale, words);

  const totals = useMemo(() => computeSheetTotals(sheet), [sheet]);
  const totalsByCol = useMemo(() => new Map(totals.map((item) => [item.columnIndex, item])), [totals]);

  const computedKpis = useMemo<ReportKpi[]>(() => {
    if (kpis && kpis.length > 0) return kpis;
    if (dataset === "business-report") {
      const summary = ["gross sales", "refunds", "net item profit", "store net result"];
      return summary.flatMap(column => {
        const total = totals.find(item => item.column === column);
        if (!total) return [];
        const result = column === "store net result" || column === "net item profit";
        const tone: ReportKpi["tone"] = result && total.sum !== 0 ? total.sum > 0 ? "success" : "danger" : "default";
        return [{ label: names[columnKey(column)] ?? column, value: formatEgp(total.sum, locale), tone }];
      });
    }
    const list: ReportKpi[] = [
      {
        label: isAr ? "إجمالي السجلات" : "Total Records",
        value: sheet.rows.length.toLocaleString("en-US"),
        tone: "default"
      }
    ];
    for (const total of totals.slice(0, 3)) {
      list.push({
        label: names[columnKey(total.column)] ?? total.column,
        value: total.isMoney
          ? formatEgp(total.sum, locale)
          : total.sum.toLocaleString("en-US"),
        tone: total.isMoney ? "success" : "default"
      });
    }
    return list;
  }, [dataset, kpis, isAr, sheet.rows.length, totals, locale, names]);

  const reportRef = useMemo(() => {
    const stamp = generatedAtUtc.replace(/\D/g, "").slice(2, 12);
    return `MAS-${dataset.toUpperCase().slice(0, 6)}-${stamp}`;
  }, [dataset, generatedAtUtc]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDone();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onDone]);

  const formatNumber = (raw: string, colIndex: number) => {
    const num = Number(raw);
    if (!Number.isFinite(num)) return raw;
    const totalMeta = totalsByCol.get(colIndex);
    if (totalMeta?.isMoney) {
      return num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return num.toLocaleString("en-US", { maximumFractionDigits: 2 });
  };

  return createPortal(
    <div
      data-print-export
      data-print-orientation={orientation}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex flex-col bg-[#03080F]/90 backdrop-blur-sm print:static print:inset-auto print:z-auto print:block print:bg-white print:backdrop-blur-none"
    >
      {/* Floating Preview Action Bar (never printed) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#1E3250] bg-[#0A1422] px-4 py-3 text-white shadow-md print:hidden md:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-[#1B8FFF]/20 text-[#86DCFF]">
            <FileText className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="m-0 truncate text-small font-bold text-white">{title}</p>
            <p className="m-0 truncate text-caption text-[#9DB0C8]">
              {t("rows", { count: sheet.rows.length })} · {range}
            </p>
          </div>
        </div>
        <div className="relative flex flex-wrap items-center gap-2">
          {sheet.columns.length > 5 ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setColumnsOpen((open) => !open)}
                className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-[#2D4566] bg-[#132238] px-3 text-caption font-semibold text-white transition-colors hover:bg-[#1B304D]"
              >
                <Columns3 className="size-4 shrink-0 text-[#86DCFF]" aria-hidden="true" />
                <span>
                  {isAr
                    ? `الأعمدة (${visibleIndices.length}/${sheet.columns.length})`
                    : `Columns (${visibleIndices.length}/${sheet.columns.length})`}
                </span>
              </button>
              {columnsOpen ? (
                <div className="absolute end-0 top-full z-20 mt-2 w-72 rounded-md border border-[#2D4566] bg-[#0E1B2E] p-3 text-start text-white shadow-xl">
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-[#1E3250] pb-2">
                    <span className="text-caption font-bold text-white">
                      {isAr ? "اختيار أعمدة التقرير" : "Select Report Columns"}
                    </span>
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setVisibleIndices(defaultVisibleColumnIndices(dataset, sheet.columns))}
                        className="font-semibold text-[#86DCFF] hover:underline"
                      >
                        {isAr ? "الأساسية" : "Key"}
                      </button>
                      <span className="text-[#4E6584]">·</span>
                      <button
                        type="button"
                        onClick={() => setVisibleIndices(sheet.columns.map((_, i) => i))}
                        className="font-semibold text-[#86DCFF] hover:underline"
                      >
                        {isAr ? "الكل" : "All"}
                      </button>
                    </div>
                  </div>
                  <div className="grid max-h-64 grid-cols-1 gap-1 overflow-y-auto pe-1">
                    {sheet.columns.map((col, idx) => (
                      <label
                        key={`${col}-${idx}`}
                        className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-caption text-[#E8F1FB] hover:bg-[#16263A]"
                      >
                        <input
                          type="checkbox"
                          checked={visibleIndices.includes(idx)}
                          onChange={() => toggleColumn(idx)}
                          className="size-3.5 accent-[#1B8FFF]"
                        />
                        <span className="truncate">{label(col)}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => setOrientation((prev) => (prev === "landscape" ? "portrait" : "landscape"))}
            className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-[#2D4566] bg-[#132238] px-3 text-caption font-semibold text-white transition-colors hover:bg-[#1B304D]"
          >
            <RotateCw className="size-4 shrink-0 text-[#86DCFF]" aria-hidden="true" />
            <span>
              {orientation === "landscape"
                ? (isAr ? "أفقي (A4 Landscape)" : "Landscape A4")
                : (isAr ? "عمودي (A4 Portrait)" : "Portrait A4")}
            </span>
          </button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            iconStart={Printer}
            onClick={() => window.print()}
          >
            {tr("printPdf")}
          </Button>
          <button
            type="button"
            onClick={onDone}
            className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-transparent px-3 text-caption font-semibold text-[#CDD8E6] transition-colors hover:bg-[#16263A] hover:text-white"
          >
            <X className="size-4 shrink-0" aria-hidden="true" />
            <span>{isAr ? "إغلاق" : "Close"}</span>
          </button>
        </div>
      </div>

      {/* Scrollable A4 Paper Stage */}
      <div className="flex-1 overflow-y-auto px-3 py-6 print:overflow-visible print:p-0 md:px-8">
        <article
          className={`doc-paper mx-auto flex flex-col overflow-hidden rounded-lg border border-[#D8DFE8] bg-white text-[#0A1422] shadow-2xl print:block print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:shadow-none ${
            orientation === "landscape" ? "max-w-[1220px]" : "max-w-[840px]"
          }`}
        >
          {/* Branded Navy Letterhead */}
          <header className="relative bg-[#0A1422] px-6 py-5 text-white [print-color-adjust:exact] print:px-5 print:py-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <BrandLogo size="sm" />
                <span className="text-[11px] font-medium tracking-wide text-[#9DB0C8]">
                  {BRAND_NAME} · {isAr ? "تقرير نظام رسمي" : "Official System Report"}
                </span>
              </div>
              <div className="flex flex-col items-end gap-1 text-end">
                <h1 className="m-0 font-display text-xl font-extrabold leading-tight text-white print:text-lg">
                  {title}
                </h1>
                <span className="text-xs font-medium text-[#CDD8E6]">{range}</span>
                <div className="mt-1 flex flex-wrap items-center justify-end gap-2 text-[11px] text-[#9DB0C8]">
                  <span dir="ltr" className="rounded bg-[#16263A] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#86dcff]">
                    {reportRef}
                  </span>
                  <span>{t("generated", { date: formatDateTimeFull(generatedAtUtc, locale) })}</span>
                </div>
              </div>
            </div>
            {/* Brand Blue 45° Signature Accent Rule */}
            <div className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-[#0A74E0] via-[#1B8FFF] to-[#86dcff]" />
          </header>

          {/* Body Content */}
          <div className="flex flex-col gap-5 p-6 print:gap-4 print:p-4">
            {/* Executive Summary KPI Strip */}
            <section
              aria-label={isAr ? "ملخص التقرير" : "Report Summary"}
              className="grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4"
            >
              {computedKpis.map((kpi, idx) => (
                <div
                  key={`${kpi.label}-${idx}`}
                  className={`flex flex-col gap-1 rounded-md border border-[#D8DFE8] border-s-4 bg-[#F8FAFC] px-3.5 py-2.5 [print-color-adjust:exact] ${
                    KPI_ACCENT[kpi.tone ?? "default"]
                  }`}
                >
                  <span className="text-[11px] font-semibold text-[#4B5A6F]">{kpi.label}</span>
                  <span dir="ltr" className="font-price text-base font-extrabold tabular-nums text-[#0A1422] print:text-sm">
                    {kpi.value}
                  </span>
                </div>
              ))}
            </section>

            {/* Data Table */}
            {sheet.rows.length === 0 ? (
              <div className="rounded-md border border-dashed border-[#BAC5D3] bg-[#F8FAFC] py-12 text-center">
                <p className="m-0 text-sm font-bold text-[#4B5A6F]">{t("empty")}</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-md border border-[#D8DFE8] print:overflow-visible print:rounded-none">
                <table className="w-full border-collapse text-[12px] leading-snug print:text-[10.5px]">
                  <thead className="[display:table-header-group]">
                    <tr className="bg-[#0A1422] text-white [print-color-adjust:exact]">
                      <th scope="col" className="w-9 whitespace-nowrap border-e border-[#1E3250] px-2 py-2.5 text-center font-bold text-[#9DB0C8]">
                        #
                      </th>
                      {visibleColumns.map(({ colIndex, name, kind }) => (
                        <th
                          key={colIndex}
                          scope="col"
                          className={`border-e border-[#1E3250] px-3 py-2.5 font-bold last:border-e-0 print:px-2.5 print:py-2 ${
                            kind === "money"
                              ? "whitespace-nowrap text-end"
                              : kind === "wide"
                                ? "min-w-[140px] text-start"
                                : "whitespace-nowrap text-start"
                          }`}
                        >
                          {label(name)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.rows.map((row, rowIndex) => (
                      <tr
                        key={rowIndex}
                        className={`break-inside-avoid border-b border-[#E9EDF2] last:border-b-0 [page-break-inside:avoid] [print-color-adjust:exact] ${
                          rowIndex % 2 === 1 ? "bg-[#F8FAFC]" : "bg-white"
                        }`}
                      >
                        <td className="whitespace-nowrap border-e border-[#E9EDF2] px-2 py-2 text-center font-price text-[10.5px] tabular-nums text-[#66768C] print:py-1.5">
                          {rowIndex + 1}
                        </td>
                        {visibleColumns.map(({ colIndex, kind }) => {
                          const raw = row[colIndex] ?? "";
                          const numeric = kind !== "compact" && isNumeric(raw);
                          const tone = !numeric ? statusBadgeTone(raw) : null;
                          const display = numeric ? formatNumber(raw, colIndex) : cellText(raw);
                          const wrapClass =
                            kind === "wide"
                              ? "min-w-[140px] break-words"
                              : "whitespace-nowrap";
                          return (
                            <td
                              key={colIndex}
                              className={`border-e border-[#E9EDF2] px-3 py-2 align-top last:border-e-0 print:px-2.5 print:py-1.5 ${wrapClass} ${
                                numeric ? "text-end font-price font-semibold tabular-nums text-[#0A1422]" : "text-start text-[#131C29]"
                              }`}
                            >
                              {tone ? (
                                <span
                                  className={`inline-block whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-bold leading-none [print-color-adjust:exact] ${BADGE_CLASSES[tone]}`}
                                >
                                  {display}
                                </span>
                              ) : (
                                <span dir="auto" className="[unicode-bidi:isolate]">
                                  {display || "—"}
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                  {totals.length > 0 ? (
                    <tfoot className="[display:table-row-group]">
                      <tr className="break-inside-avoid border-t-2 border-[#0A1422] bg-[#EAF4FF] font-bold text-[#0A1422] [page-break-inside:avoid] [print-color-adjust:exact]">
                        <td className="whitespace-nowrap border-e border-[#D3E8FF] px-2 py-2 text-center text-[10.5px] text-[#0C3B6E]">Σ</td>
                        {visibleColumns.map(({ colIndex }, visIdx) => {
                          const metric = totalsByCol.get(colIndex);
                          if (visIdx === 0 && !metric) {
                            return (
                              <td key={colIndex} className="whitespace-nowrap border-e border-[#D3E8FF] px-3 py-2 text-start text-[#0C3B6E] print:px-2.5">
                                {isAr ? `الإجمالي (${sheet.rows.length})` : `Total (${sheet.rows.length})`}
                              </td>
                            );
                          }
                          return (
                            <td
                              key={colIndex}
                              className={`whitespace-nowrap border-e border-[#D3E8FF] px-3 py-2 last:border-e-0 print:px-2.5 ${
                                metric ? "text-end font-price tabular-nums text-[#0A1422]" : ""
                              }`}
                            >
                              {metric
                                ? metric.isMoney
                                  ? formatEgp(metric.sum, locale)
                                  : metric.sum.toLocaleString(isAr ? "ar-EG" : "en-US")
                                : ""}
                            </td>
                          );
                        })}
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            )}

            {/* Official Signature & Verification Footer */}
            <footer className="mt-2 flex break-inside-avoid flex-col gap-4 border-t border-[#D8DFE8] pt-4 text-[11px] text-[#4B5A6F]">
              <div className="grid grid-cols-2 gap-8 pt-2">
                <div className="flex flex-col gap-6">
                  <span className="font-semibold text-[#131C29]">
                    {isAr ? "إعداد / المسؤول:" : "Prepared by:"}
                  </span>
                  <div className="border-b border-dashed border-[#8D9BAE]" />
                </div>
                <div className="flex flex-col gap-6">
                  <span className="font-semibold text-[#131C29]">
                    {isAr ? "اعتماد الإدارة:" : "Approved by:"}
                  </span>
                  <div className="border-b border-dashed border-[#8D9BAE]" />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E9EDF2] pt-2.5 text-[10px] text-[#66768C]">
                <span>{BRAND_NAME} — {isAr ? "مستند إلكتروني معتمد من نظام الإدارة" : "Official ERP System Report"}</span>
                <span dir="ltr" className="font-mono">{reportRef}</span>
              </div>
            </footer>
          </div>
        </article>
      </div>
    </div>,
    document.body
  );
}
