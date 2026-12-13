"use client";

import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";

interface ReportPrintBarProps {
  excelHref?: string;
  csvHref?: string;
  onPrint?: () => void;
}

/** Compact report export toolbar: Print / Save PDF, Excel (.xlsx), and CSV downloads. Hidden automatically when printing. */
export function ReportPrintBar({ excelHref, csvHref, onPrint }: ReportPrintBarProps) {
  const t = useTranslations("admin.reports");
  return (
    <span className="flex flex-wrap items-center gap-1.5 print:hidden">
      <Button
        type="button"
        variant="outline"
        size="sm"
        iconStart={Printer}
        onClick={() => (onPrint ? onPrint() : window.print())}
      >
        {t("printPdf")}
      </Button>
      {excelHref ? (
        <Button href={excelHref} variant="outline" size="sm" iconStart={FileSpreadsheet}>
          {t("exportExcel")}
        </Button>
      ) : null}
      {csvHref ? (
        <Button href={csvHref} variant="ghost" size="sm" iconStart={Download}>
          {t("exportCsv")}
        </Button>
      ) : null}
    </span>
  );
}
