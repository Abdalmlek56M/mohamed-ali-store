import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { DocumentFrame } from "@/components/document/DocumentFrame";
import { DocumentIcon } from "@/components/ds/icons";
import { INVOICE_WIDTH } from "@/features/invoice/invoice-layout";
import { InvoiceSerials } from "@/features/invoice/InvoiceSerials";
import { InvoiceSheet } from "@/features/invoice/InvoiceSheet";
import { loadInvoice } from "@/features/invoice/load-invoice";
import { invoicePageCss } from "@/features/invoice/page-footer";
import { PrintButton } from "@/features/invoice/PrintButton";
import { routing } from "@/i18n/routing";
import { formatEgp } from "@/lib/format";
import { isVoid, shapeLines, totalsRows } from "@/features/invoice/invoice-lines";


interface Props {
  params: Promise<{ locale: string; token: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "invoice" });
  return { title: t("title"), robots: { index: false } };
}

export default async function InvoicePage({ params }: Props) {
  const { locale, token } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const document = await loadInvoice(token);
  if (!document) notFound();
  const t = await getTranslations({ locale, namespace: "invoice" });
  const { invoice } = document;
  const { number } = invoice;
  const money = totalsRows(invoice);
  const pageCss = invoicePageCss(`${document.branding.storeName} · ${t("toolbar", { number })}`, t.raw("pageOf") as string, locale === "ar" ? "rtl" : "ltr");

  return (
    <div className="mx-auto max-w-[860px] px-4 pb-16 pt-8 md:px-6 md:pt-10 print:max-w-none print:p-0">
      <style dangerouslySetInnerHTML={{ __html: pageCss }} />
      <section className="mb-3 rounded-2xl border border-border bg-surface p-4 text-small shadow-xs lg:hidden print:hidden">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-h3">{t("toolbar", { number })}</h1>
          {isVoid(invoice.status) ? <strong className="text-danger">{t("void")}</strong> : null}
        </div>
        <ul className="my-3 divide-y divide-border border-y border-border">
          {shapeLines(invoice.lines).map((line) => (
            <li key={line.no} className="flex flex-col gap-1.5 py-2">
              <div className="flex items-start justify-between gap-3">
                <span className="flex min-w-0 items-baseline gap-1.5 [overflow-wrap:anywhere]"><bdi dir="ltr" className="shrink-0">{line.quantity} ×</bdi><bdi className="min-w-0">{line.name || t("build")}</bdi></span>
                <bdi className="shrink-0 font-price">{formatEgp(line.lineTotal, locale)}</bdi>
              </div>
              {line.kind === "item" ? <InvoiceSerials facts={line} /> : line.parts.map((part, index) => (
                <div key={index} className="border-s-2 border-border ps-2 text-small [overflow-wrap:anywhere]">
                  <bdi>{part.name}</bdi>
                  <InvoiceSerials facts={part} />
                </div>
              ))}
            </li>
          ))}
        </ul>
        <dl className="flex flex-col gap-1.5 tabular-nums">
          {money.discount ? <div className="flex justify-between"><dt>{t("discount")}</dt><dd>{formatEgp(invoice.discount, locale)}</dd></div> : null}
          {invoice.deliveryFee > 0 ? <div className="flex justify-between"><dt>{t("delivery")}</dt><dd>{formatEgp(invoice.deliveryFee, locale)}</dd></div> : null}
          <div className="flex justify-between text-body font-bold"><dt>{t("total")}</dt><dd>{formatEgp(invoice.total, locale)}</dd></div>
          {money.payments ? <div className="flex justify-between"><dt>{t("paid")}</dt><dd>{formatEgp(invoice.paid, locale)}</dd></div> : null}
          {money.payments ? <div className="flex justify-between"><dt>{t("remaining")}</dt><dd>{formatEgp(invoice.remaining, locale)}</dd></div> : null}
          {money.refunded ? <div className="flex justify-between"><dt>{t("refunded")}</dt><dd>{formatEgp(invoice.refunded, locale)}</dd></div> : null}
        </dl>
      </section>
      <DocumentFrame
        width={INVOICE_WIDTH} fileKind="invoice" fileLabel={number} actions={<PrintButton />}
        leading={<span className="hidden lg:flex items-center gap-2 px-1 font-bold"><DocumentIcon size={18} /><bdi>{t("toolbar", { number })}</bdi></span>}
      >
        <InvoiceSheet document={document} />
      </DocumentFrame>
    </div>
  );
}
