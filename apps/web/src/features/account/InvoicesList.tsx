"use client";

import { Eye, FileText } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { DataTable, type DataColumn } from "@/components/ds/DataTable";
import { Price } from "@/components/ds/Price";
import { formatDate } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { fetchInvoices } from "./account-api";
import { invoiceKindKey } from "./account-labels";
import { LoadBoundary, ListEmpty } from "./LoadBoundary";
import { PageHeader } from "./PageHeader";

type Invoice = Awaited<ReturnType<typeof fetchInvoices>>[number];

function InvoiceNumber({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("account.invoices");
  return (
    <span className="flex flex-wrap items-center gap-2">
      <bdi dir="ltr" className="font-price font-semibold text-text">{invoice.number}</bdi>
      {invoice.status === "Void" ? <Badge tone="danger">{t("void")}</Badge> : null}
    </span>
  );
}

function ViewButton({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("account.invoices");
  return (
    <Button href={`/i/${invoice.accessToken}`} variant="outline" size="sm" iconStart={Eye}>
      {t("view")}
    </Button>
  );
}

function Reference({ invoice }: { invoice: Invoice }) {
  return <bdi dir="ltr" className="font-price tabular-nums">{invoice.orderReference}</bdi>;
}

function InvoiceCard({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("account.invoices");
  const locale = useLocale();
  const kind = invoiceKindKey(invoice.kind);
  return (
    <li className="flex flex-col gap-3 rounded-md border border-border bg-surface p-4">
      <InvoiceNumber invoice={invoice} />
      <p className="text-small text-text-2">
        {formatDate(invoice.issuedAtUtc, locale)}
        {kind ? ` · ${t(`kind.${kind}`)}` : ""}
      </p>
      <p className="text-small text-text-2">
        {t("columns.order")}: <Reference invoice={invoice} />
      </p>
      <div className="flex items-center justify-between gap-3">
        <Price amount={invoice.total} />
        <ViewButton invoice={invoice} />
      </div>
    </li>
  );
}

function Invoices({ invoices }: { invoices: Invoice[] }) {
  const t = useTranslations("account.invoices");
  const locale = useLocale();
  const columns: DataColumn<Invoice>[] = [
    { id: "number", header: t("columns.invoice"), cell: (invoice) => <InvoiceNumber invoice={invoice} /> },
    { id: "date", header: t("columns.date"), cell: (invoice) => formatDate(invoice.issuedAtUtc, locale) },
    { id: "order", header: t("columns.order"), cell: (invoice) => <Reference invoice={invoice} /> },
    {
      id: "kind",
      header: t("columns.kind"),
      cell: (invoice) => {
        const kind = invoiceKindKey(invoice.kind);
        return kind ? t(`kind.${kind}`) : "—";
      }
    },
    { id: "total", header: t("columns.total"), align: "end", cell: (invoice) => <Price amount={invoice.total} size="sm" className="items-end" /> },
    { id: "view", header: t("columns.view"), align: "end", cell: (invoice) => <ViewButton invoice={invoice} /> }
  ];

  return (
    <>
      <div className="hidden md:block">
        <DataTable label={t("title")} columns={columns} rows={invoices} getRowId={(invoice) => invoice.accessToken} />
      </div>
      <ul className="flex flex-col gap-3 md:hidden">
        {invoices.map((invoice) => (
          <InvoiceCard key={invoice.accessToken} invoice={invoice} />
        ))}
      </ul>
    </>
  );
}

/** "Invoices": the customer's formal invoices as a table (desktop) or cards (phone); each opens its own page, a cancelled order's is marked void. */
export function InvoicesList() {
  const t = useTranslations("account.invoices");
  const { state, reload } = useLoad(fetchInvoices);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("title")} />
      <LoadBoundary state={state} reload={reload}>
        {(invoices) => (invoices.length === 0 ? <ListEmpty icon={FileText} message={t("empty")} hint={t("emptyHint")} /> : <Invoices invoices={invoices} />)}
      </LoadBoundary>
    </div>
  );
}
