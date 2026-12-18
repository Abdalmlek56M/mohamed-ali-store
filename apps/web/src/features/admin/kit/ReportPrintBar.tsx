"use client";

import { Code2, Download, FileSpreadsheet, Printer } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { ExportPrintSheet, type ReportKpi } from "../system/ExportPrintSheet";
import { parseCsv, type ExportSheet } from "../system/export-sheet";
import { downloadExport, fetchExportCsv } from "../system/system-api";
import { FormMessage } from "./PageHeader";
import { useSubmit } from "./use-submit";
import { EXPORT_CHOICES, type ExportChoice, type ExportDataset } from "../system/system-rules.ts";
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
  const submit = useSubmit();
  const [format, setFormat] = useState<ExportChoice>("xlsx");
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
      const query = { dataset, from: "", to: "" };
      if (format !== "pdf") {
        await submit.run((headers) => downloadExport({ ...query, format }, headers), te("downloaded"));
        return;
      }
      await submit.run(async (headers) => {
        const csv = await fetchExportCsv(query, headers);
        const sheet = parseCsv(csv);
        setPreview({
          dataset,
          title: pdfTitle ?? te(`datasets.${dataset}`),
          range: te("pdf.lastDays"),
          sheet,
          generatedAtUtc: new Date().toISOString()
        });
      }, te("pdf.ready"));
      return;
    }
    window.print();
  }

  return (
    <>
      <span className="flex flex-wrap items-center gap-1.5 print:hidden">
        {dataset ? (
          <select
            aria-label={te("format")}
            value={format}
            disabled={submit.busy}
            onChange={(event) => setFormat(event.target.value as ExportChoice)}
            className="min-h-10 max-w-40 rounded-lg border border-border bg-surface px-2 text-small text-text focus-visible:outline-2 focus-visible:outline-focus"
          >
            {EXPORT_CHOICES.map((choice) => <option key={choice} value={choice}>{te(`formats.${choice}`)}</option>)}
          </select>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          iconStart={dataset && format !== "pdf" ? Download : Printer}
          loading={busy || submit.busy}
          onClick={() => void handlePrintClick()}
        >
          {dataset && format !== "pdf" ? te("download") : t("printPdf")}
        </Button>
        {excelHref ? (
          <Button href={excelHref} variant="outline" size="sm" iconStart={FileSpreadsheet}>
            {t("exportExcel")}
          </Button>
        ) : null}
        {xmlHref ? (
          <Button href={xmlHref} variant="ghost" size="sm" iconStart={Code2}>
            {te("formats.xml")}
          </Button>
        ) : null}
        {csvHref ? (
          <Button href={csvHref} variant="ghost" size="sm" iconStart={Download}>
            {t("exportCsv")}
          </Button>
        ) : null}
      </span>
      <FormMessage message={submit.errors.general} />
      {submit.dialog}
      {preview ? <ExportPrintSheet {...preview} onDone={() => setPreview(null)} /> : null}
    </>
  );
}
