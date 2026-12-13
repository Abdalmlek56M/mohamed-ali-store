"use client";

import { AlertTriangle, ArrowLeft, CheckCircle2, ClipboardCheck, PackageCheck, ScanBarcode, Trash2, XCircle } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { ConfirmDialog } from "@/components/ds/ConfirmDialog";
import { StatCard } from "@/components/ds/StatCard";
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
  stocktakeOutcomeKey,
  stocktakeOutcomeTone,
  stocktakeProgress,
  stocktakeStatusKey,
  stocktakeStatusTone
} from "./stocktake-rules";

type SessionTab = "missing" | "scans" | "discrepancies";

/** Live physical barcode stocktake workspace with USB scanner input, variance tabs, Excel/CSV export, and printable PDF report. */
export function StocktakeSessionScreen({ id }: { id: string }) {
  const t = useTranslations("admin.stocktake");
  const locale = useLocale();
  const toast = useToast();
  const { has } = usePermissions();
  const canAdjust = has("Inventory.StockAdjust");

  const { state, reload } = useLoad(useCallback(() => fetchStocktakeDetail(id), [id]));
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
    if (!isOpen || !canAdjust) return;
    if (!code?.trim() && !unitId) return;
    setScanning(true);
    try {
      const res = await scanStocktake(session.id, code?.trim() || null, unitId);
      const tone = res.duplicate
        ? "warning"
        : res.scan?.outcome === "Matched"
          ? "success"
          : res.scan?.outcome === "Unexpected"
            ? "warning"
            : "danger";
      setLastFeedback({ tone, text: res.message });
      setScanInput("");
      reload();
    } catch {
      toast(t("scanFailed"), "error");
    } finally {
      setScanning(false);
      requestAnimationFrame(() => formRef.current?.querySelector("input")?.focus());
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
    {
      key: "serial",
      header: t("columns.serial"),
      cell: (u) => <span dir="ltr" className="font-price text-small text-text-2">{u.serialNumber || "—"}</span>
    },
    {
      key: "condition",
      header: t("columns.condition"),
      cell: (u) => <Badge tone="neutral">{u.condition}</Badge>
    },
    ...(missingUnits.some((u) => u.acquisitionCost !== null)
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
      cell: (s) => <span dir="ltr" className="font-mono text-small font-semibold text-text">{s.scannedCode}</span>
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
          <Button size="sm" variant="ghost" iconStart={Trash2} onClick={() => void handleRemoveScan(s.id)}>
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
            <h1 className="m-0 font-display text-h2 font-bold text-text">Mohamed Ali Computer Store</h1>
            <p className="m-0 mt-1 text-small text-text-2">{t("printSubtitle", { code: session.code })}</p>
          </div>
          <div className="text-end text-caption text-text-2">
            <div dir="ltr" className="font-mono font-bold">{session.code}</div>
            <div dir="ltr">{formatDateTime(session.createdAtUtc, locale)}</div>
          </div>
        </div>
      </div>

      <div className="print:hidden">
        <Button href="/admin/stocktake" variant="ghost" size="sm" iconStart={ArrowLeft}>
          {t("backToList")}
        </Button>
      </div>

      <PageHeader
        title={`${session.code}${session.title ? ` · ${session.title}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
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
                  columns: [t("columns.outcome"), t("columns.itemCode"), t("columns.itemName"), t("columns.serial"), t("columns.condition")],
                  rows: [
                    ...missingUnits.map((u) => ["Missing", u.stockItemCode, u.name, u.serialNumber || "—", u.condition]),
                    ...scans.map((s) => [s.outcome, s.itemCode || s.scannedCode, s.itemName || "—", s.scannedCode, "—"])
                  ]
                }
              })}
            />
            {isOpen && canAdjust ? (
              <>
                <Button variant="primary" size="sm" iconStart={CheckCircle2} onClick={() => setConfirmComplete(true)}>
                  {t("completeAction")}
                </Button>
                <Button variant="ghost" size="sm" iconStart={XCircle} onClick={() => setConfirmCancel(true)}>
                  {t("cancelAction")}
                </Button>
              </>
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
        <div className="h-2.5 w-full max-w-xs overflow-hidden rounded-xs bg-surface-3">
          <div className="h-full bg-primary transition-all duration-200" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("stats.expected")} value={String(session.expectedCount)} icon={ClipboardCheck} />
        <StatCard label={t("stats.matched")} value={String(session.matchedCount)} icon={PackageCheck} />
        <StatCard label={t("stats.missing")} value={String(session.missingCount)} icon={AlertTriangle} />
        <StatCard label={t("stats.extra")} value={String(session.extraCount)} icon={ScanBarcode} />
      </div>

      {/* Fast Barcode Scanner Input */}
      {isOpen && canAdjust ? (
        <form
          ref={formRef}
          className="flex flex-col gap-3 rounded-md border border-primary/30 bg-surface p-4 print:hidden"
          onSubmit={(event) => {
            event.preventDefault();
            void submitScan(scanInput);
          }}
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-60 flex-1">
              <TextField
                label={t("scanLabel")}
                dir="ltr"
                value={scanInput}
                onChange={(event) => setScanInput(event.target.value)}
                autoFocus
                helper={t("scanHint")}
              />
            </div>
            <Button type="submit" variant="primary" iconStart={ScanBarcode} loading={scanning} disabled={!scanInput.trim()}>
              {t("scanAction")}
            </Button>
          </div>
          {lastFeedback ? <Alert tone={lastFeedback.tone} title={lastFeedback.text} /> : null}
        </form>
      ) : null}

      {/* Tabs */}
      <div role="tablist" aria-label={t("tabsLabel")} className="flex max-w-full flex-wrap gap-1 rounded-md border border-border bg-surface p-1 print:hidden">
        {(
          [
            { key: "missing", label: `${t("tabs.missing")} (${missingUnits.length})` },
            { key: "scans", label: `${t("tabs.scans")} (${scans.length})` },
            { key: "discrepancies", label: `${t("tabs.discrepancies")} (${missingUnits.length + unexpectedScans.length})` }
          ] as { key: SessionTab; label: string }[]
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            onClick={() => setTab(item.key)}
            className={`flex h-9 items-center whitespace-nowrap rounded-sm px-3 text-small transition-colors duration-120 ease-standard ${
              tab === item.key ? "bg-primary font-semibold text-on-primary" : "font-medium text-text-2 hover:bg-surface-3 hover:text-text"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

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
