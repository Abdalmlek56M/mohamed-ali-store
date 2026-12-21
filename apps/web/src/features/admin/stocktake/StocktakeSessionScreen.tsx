"use client";

import { BRAND_NAME } from "@/lib/seo/brand";
import { AlertTriangle, ArrowLeft, ArrowRight, ChevronDown, FileDown, CheckCircle2, ClipboardCheck, PackageCheck, ScanBarcode, Trash2, XCircle } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { StatCard } from "@/components/ds/StatCard";
import { Tabs } from "@/components/ds/Tabs";
import { parseCondition } from "@/lib/condition";
import { TextField } from "@/components/ds/TextField";
import { formatDateTime, formatEgp } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { actionsColumn, DataTable, type Column } from "../kit/DataTable";
import { ErrorPanel, LoadingCard } from "../kit/LoadState";
import { PageHeader } from "../kit/PageHeader";
import { ReportPrintBar } from "../kit/ReportPrintBar";
import { useToast } from "../kit/Toast";
import { usePermissions } from "../use-permissions";
import {
  cancelStocktake,
  completeStocktake,
  fetchStocktakeDetail,
  removeStocktakeScan,
  scanStocktake,
  stocktakeExportHref,
  type StocktakeMissingUnit,
  type StocktakeScan
} from "./stocktake-api";
import {
  validScanLength,
  stocktakeOutcomeKey,
  stocktakeOutcomeTone,
  stocktakeProgress,
  stocktakeStatusKey,
  stocktakeStatusTone
} from "./stocktake-rules";

const SCAN_FEEDBACK = {
  Matched: { key: "matchedScan", tone: "success" },
  Unexpected: { key: "extraScan", tone: "warning" },
  Unknown: { key: "unknownScan", tone: "danger" }
} as const;

type SessionTab = "missing" | "scans" | "discrepancies";

/** Live physical barcode stocktake workspace with USB scanner input, variance tabs, Excel/CSV export, and printable PDF report. */
export function StocktakeSessionScreen({ id }: { id: string }) {
  const t = useTranslations("admin.stocktake");
  const locale = useLocale();
  const condition = useTranslations("common.condition");
  const conditionLabel = (raw: string) => {
    const value = parseCondition(raw);
    return value ? condition(value) : raw;
  };
  const toast = useToast();
  const { has } = usePermissions();
  const showSerials = has("Inventory.ViewSerials");
  const canAdjust = has("Inventory.StockAdjust");

  const { state, reload, updateData } = useLoad(useCallback(() => fetchStocktakeDetail(id), [id]));
  const [tab, setTab] = useState<SessionTab>("missing");
  const [scanInput, setScanInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<{ tone: "success" | "warning" | "danger"; text: string } | null>(null);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  if (state.status === "loading") return <LoadingCard className="h-72" label={t("loading")} />;
  if (state.status === "error") return <ErrorPanel message={t("failed")} retryLabel={t("retry")} onRetry={reload} />;

  const { session, scans, missingUnits } = state.data;
  const isOpen = session.status === "Open";
  const pct = stocktakeProgress(session.matchedCount, session.expectedCount);
  const unexpectedScans = scans.filter((s) => s.outcome !== "Matched");

  async function submitScan(code: string | null, unitId?: string | null) {
    if (!isOpen || !canAdjust || scanning) return;
    if (code && !validScanLength(code)) { toast(t("scanTooLong"), "error"); return; }
    if (!code?.trim() && !unitId) return;
    setScanning(true);
    try {
      const res = await scanStocktake(session.id, code?.trim() || null, unitId);
      const outcome = stocktakeOutcomeKey(res.scan?.outcome ?? "Unknown");
      const { tone, key } = res.duplicate ? { tone: "warning" as const, key: "duplicateScan" as const } : SCAN_FEEDBACK[outcome];
      setLastFeedback({ tone, text: [t(key), res.scan?.itemName].filter(Boolean).join(" · ") });
      if (!unitId) setScanInput(current => current === code ? "" : current);
      // Keep the scanner mounted. A failed refresh must not be reported as a failed scan.
      try {
        const updated = await fetchStocktakeDetail(session.id);
        updateData(() => updated);
      } catch {
        reload();
      }
    } catch {
      toast(t("scanFailed"), "error");
    } finally {
      setScanning(false);
      if (!unitId && window.matchMedia("(pointer: fine)").matches) formRef.current?.querySelector("input")?.focus({ preventScroll: true });
    }
  }

  async function handleRemoveScan(scanId: string) {
    try {
      await removeStocktakeScan(session.id, scanId);
      reload();
    } catch {
      toast(t("scanFailed"), "error");
    }
  }

  async function handleComplete() {
    setBusyAction(true);
    try {
      await completeStocktake(session.id, session.notes ?? null, session.rowVersion);
      setConfirmComplete(false);
      toast(t("completedToast"));
      reload();
    } catch {
      toast(t("actionFailed"), "error");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCancel() {
    setBusyAction(true);
    try {
      await cancelStocktake(session.id, session.rowVersion);
      setConfirmCancel(false);
      toast(t("cancelledToast"));
      reload();
    } catch {
      toast(t("actionFailed"), "error");
    } finally {
      setBusyAction(false);
    }
  }

  const missingColumns: Column<StocktakeMissingUnit>[] = [
    {
      key: "code",
      header: t("columns.itemCode"),
      cell: (u) => <span dir="ltr" className="font-mono text-small font-semibold text-text">{u.stockItemCode}</span>
    },
    {
      key: "name",
      header: t("columns.itemName"),
      cell: (u) => <span className="text-small font-medium text-text">{u.name}</span>
    },
    ...(showSerials ? [{
      key: "serial",
      header: t("columns.serial"),
      cell: (u: StocktakeMissingUnit) => <span dir="ltr" className="font-price text-small text-text-2 [overflow-wrap:anywhere]">{u.serialNumber || "—"}</span>
    }] : []),
    {
      key: "condition",
      header: t("columns.condition"),
      cell: (u) => <Badge tone="neutral">{conditionLabel(u.condition)}</Badge>
    },
    ...(has("Inventory.ViewCosts") && missingUnits.some((u) => u.acquisitionCost !== null)
      ? [{
          key: "cost",
          header: t("columns.cost"),
          align: "end" as const,
          cell: (u: StocktakeMissingUnit) => (
            <span dir="ltr" className="font-price text-small font-semibold text-text">
              {u.acquisitionCost !== null ? formatEgp(u.acquisitionCost, locale) : "—"}
            </span>
          )
        }]
      : []),
    ...(isOpen && canAdjust
      ? [actionsColumn<StocktakeMissingUnit>((u) => (
          <Button
            size="sm"
            variant="outline"
            iconStart={CheckCircle2}
            disabled={scanning}
            onClick={() => void submitScan(null, u.unitId)}
          >
            {t("markFound")}
          </Button>
        ))]
      : [])
  ];

  const scanColumns: Column<StocktakeScan>[] = [
    {
      key: "time",
      header: t("columns.time"),
      cell: (s) => <span dir="ltr" className="whitespace-nowrap font-price text-small text-text-2">{formatDateTime(s.scannedAtUtc, locale)}</span>
    },
    {
      key: "scanned",
      header: t("columns.scannedCode"),
      cell: (s) => <span dir="ltr" className="font-mono text-small font-semibold text-text [overflow-wrap:anywhere]">{s.scannedCode}</span>
    },
    {
      key: "item",
      header: t("columns.itemName"),
      cell: (s) => (
        <span className="flex flex-col gap-0.5">
          <span className="text-small font-medium text-text">{s.itemName || "—"}</span>
          {s.itemCode ? <span dir="ltr" className="font-price text-caption text-text-3">{s.itemCode}</span> : null}
        </span>
      )
    },
    {
      key: "outcome",
      header: t("columns.outcome"),
      cell: (s) => <Badge tone={stocktakeOutcomeTone(s.outcome)}>{t(`outcomes.${stocktakeOutcomeKey(s.outcome)}`)}</Badge>
    },
    ...(isOpen && canAdjust
      ? [actionsColumn<StocktakeScan>((s) => (
          <Button size="sm" variant="ghost" iconStart={Trash2} disabled={scanning} onClick={() => void handleRemoveScan(s.id)}>
            {t("removeScan")}
          </Button>
        ))]
      : [])
  ];

  return (
    <>
      {/* Printable PDF Letterhead — only visible when printing / saving as PDF */}
      <div className="hidden border-b-2 border-border pb-4 print:block">
        <div className="flex items-baseline justify-between gap-4">
          <div>
            <h1 className="m-0 font-display text-h2 font-bold text-text">{BRAND_NAME}</h1>
            <p className="m-0 mt-1 text-small text-text-2">{t("printSubtitle", { code: session.code })}</p>
          </div>
          <div className="text-end text-caption text-text-2">
            <div dir="ltr" className="font-mono font-bold">{session.code}</div>
            <div dir="ltr">{formatDateTime(session.createdAtUtc, locale)}</div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button href="/admin/stocktake" variant="ghost" size="sm" iconStart={locale === "ar" ? ArrowRight : ArrowLeft}>
          {t("backToList")}
        </Button>
        <bdi dir="ltr" className="rounded-lg bg-surface-3 px-2 py-1 font-mono text-caption font-semibold text-text-2">{session.code}</bdi>
      </div>

      <PageHeader
        title={session.title || t("title")}
        actions={
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 print:hidden">
            <details className="group min-w-0 max-sm:w-full">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-2 rounded-xl border border-border bg-surface px-3 text-small font-semibold text-text hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus">
                <FileDown className="size-4 text-link" aria-hidden="true" />
                {t("reportTools")}
                <ChevronDown className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
              </summary>
              <div className="mt-2 rounded-xl border border-border bg-surface p-2">
                <ReportPrintBar
                  excelHref={stocktakeExportHref(session.id, "xlsx")}
                  xmlHref={stocktakeExportHref(session.id, "xml")}
                  csvHref={stocktakeExportHref(session.id, "csv")}
                  buildPdf={() => ({
                    title: `${t("printSubtitle", { code: session.code })}${session.title ? ` · ${session.title}` : ""}`,
                    range: formatDateTime(session.createdAtUtc, locale),
                    defaultOrientation: "landscape",
                    kpis: [
                      { label: t("stats.expected"), value: String(session.expectedCount), tone: "default" },
                      { label: t("stats.matched"), value: `${session.matchedCount} (${pct}%)`, tone: "success" },
                      { label: t("stats.missing"), value: String(session.missingCount), tone: session.missingCount > 0 ? "danger" : "success" },
                      { label: t("stats.extra"), value: String(session.extraCount), tone: session.extraCount > 0 ? "warning" : "default" }
                    ],
                    sheet: {
                      columns: [t("columns.outcome"), t("columns.itemCode"), t("columns.itemName"), ...(showSerials ? [t("columns.serial")] : []), t("columns.condition")],
                      rows: [
                        ...missingUnits.map((u) => [t("stats.missing"), u.stockItemCode, u.name, ...(showSerials ? [u.serialNumber || "—"] : []), conditionLabel(u.condition)]),
                        ...scans.map((s) => [t(`outcomes.${stocktakeOutcomeKey(s.outcome)}`), s.itemCode || "—", s.itemName || "—", ...(showSerials ? [s.scannedCode] : []), "—"])
                      ]
                    }
                  })}
                />
              </div>
            </details>
            {isOpen && canAdjust ? (
              <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:grow max-sm:[&>button]:px-2">
                <Button variant="primary" size="sm" iconStart={CheckCircle2} disabled={busyAction || scanning} onClick={() => setConfirmComplete(true)}>
                  {t("completeAction")}
                </Button>
                <Button variant="ghost" size="sm" iconStart={XCircle} disabled={busyAction || scanning} onClick={() => setConfirmCancel(true)}>
                  {t("cancelAction")}
                </Button>
              </div>
            ) : null}
          </div>
        }
      />

      {/* Status + Progress */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface px-4 py-3">
        <div className="flex items-center gap-2">
          <Badge tone={stocktakeStatusTone(session.status)}>{t(`statuses.${stocktakeStatusKey(session.status)}`)}</Badge>
          <span className="text-small text-text-2">
            {t("progressLabel", { matched: session.matchedCount, expected: session.expectedCount, pct })}
          </span>
        </div>
        <div role="progressbar" aria-label={t("columns.progress")} aria-valuenow={pct} className="h-2.5 w-full max-w-xs overflow-hidden rounded-full bg-surface-3">
          <div className="h-full bg-primary transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <StatCard compactMobile label={t("stats.expected")} value={String(session.expectedCount)} icon={ClipboardCheck} />
        <StatCard compactMobile label={t("stats.matched")} value={String(session.matchedCount)} icon={PackageCheck} />
        <StatCard compactMobile label={t("stats.missing")} value={String(session.missingCount)} icon={AlertTriangle} />
        <StatCard compactMobile label={t("stats.extra")} value={String(session.extraCount)} icon={ScanBarcode} />
      </div>

      {/* Fast Barcode Scanner Input */}
      {isOpen && canAdjust ? (
        <form
          ref={formRef}
          className="flex min-w-0 flex-col gap-3 rounded-2xl border border-primary/30 bg-primary-soft/40 p-3 sm:p-4 print:hidden"
          onSubmit={(event) => {
            event.preventDefault();
            void submitScan(scanInput);
          }}
        >
          <div className="grid min-w-0 items-start gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0">
              <TextField
                label={t("scanLabel")}
                dir="ltr"
                value={scanInput}
                onChange={(event) => setScanInput(event.target.value)}
                startIcon={ScanBarcode}
                autoFocus={typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches}
                autoComplete="off"
                helper={t("scanHint")}
                error={!validScanLength(scanInput) ? t("scanTooLong") : undefined}
              />
            </div>
            <Button type="submit" className="sm:mt-6" variant="primary" iconStart={ScanBarcode} loading={scanning} disabled={!scanInput.trim() || !validScanLength(scanInput)}>
              {t("scanAction")}
            </Button>
          </div>
          {lastFeedback ? <Alert tone={lastFeedback.tone} title={lastFeedback.text} /> : null}
        </form>
      ) : null}

      <Tabs
        label={t("tabsLabel")}
        className="print:hidden"
        idPrefix="stocktake"
        value={tab}
        onValueChange={(value) => setTab(value as SessionTab)}
        items={[
          { value: "missing", label: t("tabs.missing"), count: missingUnits.length },
          { value: "scans", label: t("tabs.scans"), count: scans.length },
          { value: "discrepancies", label: t("tabs.discrepancies"), count: missingUnits.length + unexpectedScans.length }
        ]}
      />
      <div role="tabpanel" id={`stocktake-panel-${tab}`} aria-labelledby={`stocktake-tab-${tab}`} tabIndex={0} className="min-w-0 rounded-xl focus-visible:outline-2 focus-visible:outline-focus">
        {tab === "missing" ? (
          <DataTable
            label={t("tabs.missing")}
            columns={missingColumns}
            state={{ status: "ready", data: missingUnits }}
            onRetry={reload}
            rowKey={(u) => u.unitId}
            empty={t("emptyMissing")}
          />
        ) : tab === "scans" ? (
          <DataTable
            label={t("tabs.scans")}
            columns={scanColumns}
            state={{ status: "ready", data: scans }}
            onRetry={reload}
            rowKey={(s) => s.id}
            empty={t("emptyScans")}
          />
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <h2 className="m-0 font-display text-h4 font-bold text-text">{t("tabs.missing")} ({missingUnits.length})</h2>
              <DataTable
                label={t("tabs.missing")}
                columns={missingColumns}
                state={{ status: "ready", data: missingUnits }}
                onRetry={reload}
                rowKey={(u) => u.unitId}
                empty={t("emptyMissing")}
              />
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="m-0 font-display text-h4 font-bold text-text">{t("tabs.unexpected")} ({unexpectedScans.length})</h2>
              <DataTable
                label={t("tabs.unexpected")}
                columns={scanColumns}
                state={{ status: "ready", data: unexpectedScans }}
                onRetry={reload}
                rowKey={(s) => s.id}
                empty={t("emptyUnexpected")}
              />
            </div>
          </div>
        )}
      </div>

      {/* Print signature footer */}
      <div className="mt-8 hidden justify-between border-t border-border pt-6 text-small text-text-2 print:flex">
        <span>{t("printPreparedBy")}: _______________________</span>
        <span>{t("printApprovedBy")}: _______________________</span>
      </div>

      <ConfirmDialog
        open={confirmComplete}
        title={t("completeConfirm.title")}
        description={t("completeConfirm.body", { missing: session.missingCount, extra: session.extraCount })}
        confirmLabel={t("completeAction")}
        busy={busyAction}
        onConfirm={() => void handleComplete()}
        onClose={() => setConfirmComplete(false)}
      />

      <ConfirmDialog
        open={confirmCancel}
        title={t("cancelConfirm.title")}
        description={t("cancelConfirm.body")}
        confirmLabel={t("cancelAction")}
        tone="danger"
        busy={busyAction}
        onConfirm={() => void handleCancel()}
        onClose={() => setConfirmCancel(false)}
      />
    </>
  );
}
