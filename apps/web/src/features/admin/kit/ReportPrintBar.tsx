"use client";

import { Code2, Download, FileSpreadsheet, Printer } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { ExportPrintSheet, type ReportKpi } from "../system/ExportPrintSheet";
import { parseCsv, type ExportSheet } from "../system/export-sheet";
import { fetchExportCsv } from "../system/system-api";
import type { ExportDataset } from "../system/system-rules.ts";
import { useToast } from "./Toast";

export interface CustomPdfReport {
  title: string;
  range: string;
  sheet: ExportSheet;
  kpis?: ReportKpi[];
  defaultOrientation?: "landscape" | "portrait";
}

interface ReportPrintBarProps {
  /** Backend dataset name: clicking Print/PDF fetches the full CSV and renders the Executive A4 PDF Preview. */
  dataset?: ExportDataset;
  /** Optional custom title for the PDF report header. */
  pdfTitle?: string;
  /** Custom synchronous or async builder for non-dataset reports (e.g. Stocktake session). */
  buildPdf?: () => CustomPdfReport | Promise<CustomPdfReport>;
  excelHref?: string;
  csvHref?: string;
  xmlHref?: string;
  onPrint?: () => void;
}

/**
 * Executive report export toolbar:
 * - Print / Save PDF opens a full A4 branded live preview & print engine (zero admin chrome leakage).
 * - Excel (.xlsx) downloads the styled OpenXML workbook.
 * - CSV & XML download structured exports.
 */
export function ReportPrintBar({
  dataset,
  pdfTitle,
  buildPdf,
  excelHref,
  csvHref,
  xmlHref,
  onPrint
}: ReportPrintBarProps) {
  const t = useTranslations("admin.reports");
  const te = useTranslations("admin.system.export");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{
    dataset: ExportDataset | "stocktake" | "custom";
    title: string;
    range: string;
    sheet: ExportSheet;
    kpis?: ReportKpi[];
    defaultOrientation?: "landscape" | "portrait";
    generatedAtUtc: string;
  } | null>(null);

  async function handlePrintClick() {
    if (onPrint) {
      onPrint();
      return;
    }
    if (buildPdf) {
      setBusy(true);
      try {
        const built = await buildPdf();
        setPreview({
          dataset: "stocktake",
          title: built.title,
          range: built.range,
          sheet: built.sheet,
          kpis: built.kpis,
          defaultOrientation: built.defaultOrientation,
          generatedAtUtc: new Date().toISOString()
        });
      } catch {
        toast(te("pdf.empty"), "error");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (dataset) {
      setBusy(true);
      try {
        const csv = await fetchExportCsv({ dataset, from: "", to: "" }, {});
        const sheet = parseCsv(csv);
        setPreview({
          dataset,
          title: pdfTitle ?? te(`datasets.${dataset}`),
          range: te("pdf.lastDays"),
          sheet,
          generatedAtUtc: new Date().toISOString()
        });
      } catch {
        toast(te("pdf.empty"), "error");
      } finally {
        setBusy(false);
      }
      return;
    }
    window.print();
  }

  return (
    <>
      <span className="flex flex-wrap items-center gap-1.5 print:hidden">
        <Button
          type="button"
          variant="outline"
          size="sm"
          iconStart={Printer}
          loading={busy}
          onClick={() => void handlePrintClick()}
        >
          {t("printPdf")}
        </Button>
        {excelHref ? (
          <Button href={excelHref} variant="outline" size="sm" iconStart={FileSpreadsheet}>
            {t("exportExcel")}
          </Button>
        ) : null}
        {xmlHref ? (
          <Button href={xmlHref} variant="ghost" size="sm" iconStart={Code2}>
            XML
          </Button>
        ) : null}
        {csvHref ? (
          <Button href={csvHref} variant="ghost" size="sm" iconStart={Download}>
            {t("exportCsv")}
          </Button>
        ) : null}
      </span>
      {preview ? <ExportPrintSheet {...preview} onDone={() => setPreview(null)} /> : null}
    </>
  );
}
