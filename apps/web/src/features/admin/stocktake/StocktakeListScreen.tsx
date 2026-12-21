"use client";

import { ClipboardCheck, Plus, ScanBarcode } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { TextField } from "@/components/ds/TextField";
import { Link, useRouter } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { DataTable, type Column } from "../kit/DataTable";
import { Dialog } from "../kit/Dialog";
import { FormMessage, PageHeader } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { usePermissions } from "../use-permissions";
import { createStocktake, fetchStocktakes, type StocktakeSummary } from "./stocktake-api";
import { stocktakeProgress, stocktakeStatusKey, stocktakeStatusTone } from "./stocktake-rules";

/** ADM-Stocktake: list of physical inventory counting sessions, plus quick creation of a new barcode stocktake. */
export function StocktakeListScreen() {
  const t = useTranslations("admin.stocktake");
  const locale = useLocale();
  const router = useRouter();
  const { has } = usePermissions();
  const canAdjust = has("Inventory.StockAdjust");

  const { state, reload } = useLoad(useCallback(() => fetchStocktakes(), []));
  const [creating, setCreating] = useState(false);

  const columns: Column<StocktakeSummary>[] = [
    {
      key: "code",
      header: t("columns.code"),
      cell: (row) => (
        <span className="flex flex-col gap-0.5">
          <Link
            href={`/admin/stocktake/${row.id}`}
            onClick={(event) => event.stopPropagation()}
            dir="ltr"
            className="w-fit rounded-lg bg-primary-soft px-2 py-1.5 font-mono text-small font-semibold text-link hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-focus"
          >
            {row.code}
          </Link>
          {row.title ? <span className="text-small font-medium text-text [overflow-wrap:anywhere]">{row.title}</span> : null}
        </span>
      )
    },
    {
      key: "date",
      header: t("columns.date"),
      cell: (row) => <span dir="ltr" className="whitespace-nowrap font-price text-small text-text-2">{formatDateTime(row.createdAtUtc, locale)}</span>
    },
    {
      key: "status",
      header: t("columns.status"),
      cell: (row) => <Badge tone={stocktakeStatusTone(row.status)}>{t(`statuses.${stocktakeStatusKey(row.status)}`)}</Badge>
    },
    {
      key: "progress",
      header: t("columns.progress"),
      align: "end",
      cell: (row) => {
        const pct = stocktakeProgress(row.matchedCount, row.expectedCount);
        return (
          <span dir="ltr" className="font-price text-small font-semibold text-text tabular-nums">
            {row.matchedCount} / {row.expectedCount} ({pct}%)
          </span>
        );
      }
    },
    {
      key: "missing",
      header: t("columns.missing"),
      align: "end",
      cell: (row) => (
        <Badge tone={row.missingCount > 0 ? "warning" : "success"}>
          <span dir="ltr" className="font-price tabular-nums">{row.missingCount}</span>
        </Badge>
      )
    },
    {
      key: "extra",
      header: t("columns.extra"),
      align: "end",
      cell: (row) => (
        <Badge tone={row.extraCount > 0 ? "danger" : "neutral"}>
          <span dir="ltr" className="font-price tabular-nums">{row.extraCount}</span>
        </Badge>
      )
    }
  ];

  return (
    <>
      <PageHeader
        title={t("title")}
        actions={
          canAdjust ? (
            <Button variant="primary" iconStart={Plus} onClick={() => setCreating(true)}>
              {t("newAction")}
            </Button>
          ) : null
        }
      />

      <DataTable
        label={t("title")}
        columns={columns}
        state={state}
        onRetry={reload}
        rowKey={(row) => row.id}
        empty={t("empty")}
        onRowClick={(row) => router.push(`/admin/stocktake/${row.id}`)}
      />

      {creating ? (
        <NewStocktakeDialog
          onClose={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false);
            router.push(`/admin/stocktake/${created.id}`);
          }}
        />
      ) : null}
    </>
  );
}

function NewStocktakeDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (session: StocktakeSummary) => void }) {
  const t = useTranslations("admin.stocktake.create");
  const submit = useSubmit();
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");

  return (
    <Dialog open onClose={onClose} title={t("title")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit.run(async () => {
            const created = await createStocktake(title.trim() || null, notes.trim() || null);
            onCreated(created);
          }, t("done"));
        }}
      >
        <p className="m-0 text-small text-text-2">{t("hint")}</p>
        <TextField label={t("nameLabel")} value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} />
        <TextField label={t("notesLabel")} value={notes} maxLength={500} onChange={(event) => setNotes(event.target.value)} />
        <FormMessage message={submit.errors.general} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" iconStart={ScanBarcode} loading={submit.busy}>{t("confirm")}</Button>
        </div>
        {submit.dialog}
      </form>
    </Dialog>
  );
}

export { ClipboardCheck };
