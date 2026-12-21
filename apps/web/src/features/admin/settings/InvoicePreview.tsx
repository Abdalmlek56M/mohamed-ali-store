"use client";

import { BRAND_NAME } from "@/lib/seo/brand";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ScaledPaper } from "@/components/document/ScaledPaper";
import { INVOICE_WIDTH } from "@/features/invoice/invoice-layout";
import { InvoiceBackgroundMark, InvoiceHeader } from "@/features/invoice/InvoiceHeader";
import { sampleInvoiceNumber } from "./preview-rules";

/** A grey bar standing for a line of text on the sample invoice. */
function Bar({ width }: { width: string }) {
  return <span aria-hidden="true" className="block h-3 rounded-full bg-border" style={{ width }} />;
}

/**
 * Live preview of the customer invoice header and layout, with an interactive toggle between
 * full-color screen display and ink-saving B&W print preview.
 */
export function InvoicePreview({ storeName, prefix, backgroundLogo, warrantyQr, termsLine }: {
  storeName: string;
  prefix: string;
  backgroundLogo: boolean;
  warrantyQr: boolean;
  termsLine: string;
}) {
  const t = useTranslations("invoice");
  const tp = useTranslations("admin.settings.invoicePreview");
  const ti = useTranslations("admin.settings.invoice");
  const [bwMode, setBwMode] = useState(false);
  const name = storeName.trim() || BRAND_NAME;

  return (
    <figure className="m-0 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-small font-semibold text-text">{tp("title")}</figcaption>
        <div role="group" aria-label={tp("title")} className="inline-flex rounded-xl bg-surface-2 p-0.5 ring-1 ring-border/70">
          <button
            type="button"
            aria-pressed={!bwMode}
            onClick={() => setBwMode(false)}
            className={`min-h-[34px] rounded-lg px-3 text-caption font-semibold transition-all duration-200 ease-standard ${
              !bwMode ? "bg-surface text-link shadow-2xs" : "text-text-2 hover:text-text"
            }`}
          >
            {ti("previewScreen")}
          </button>
          <button
            type="button"
            aria-pressed={bwMode}
            onClick={() => setBwMode(true)}
            className={`min-h-[34px] rounded-lg px-3 text-caption font-semibold transition-all duration-200 ease-standard ${
              bwMode ? "bg-surface text-link shadow-2xs" : "text-text-2 hover:text-text"
            }`}
          >
            {ti("previewPrintBw")}
          </button>
        </div>
      </div>
      <div role="img" aria-label={tp("alt")} className={`overflow-hidden rounded-2xl border border-border/80 shadow-xs ${bwMode ? "grayscale" : ""}`}>
        <ScaledPaper width={INVOICE_WIDTH}>
          <article className="doc-paper relative isolate overflow-hidden bg-surface text-text">
            {backgroundLogo ? <InvoiceBackgroundMark storeName={name} /> : null}
            <InvoiceHeader storeName={name} title={t("title")} kindLabel={t("kind.Parts")} bw={bwMode} />
            <div className="flex flex-col gap-5 p-8">
              <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl border border-border p-4 md:grid-cols-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <dt className="text-caption font-medium text-text-2">{t("number")}</dt>
                  <dd dir="ltr" className="m-0 text-start font-price text-body font-bold tabular-nums text-text">
                    {sampleInvoiceNumber(prefix, new Date().getFullYear())}
                  </dd>
                </div>
                <span className="flex flex-col gap-2 pt-1"><Bar width="70%" /><Bar width="50%" /></span>
                <span className="flex flex-col gap-2 pt-1"><Bar width="60%" /><Bar width="80%" /></span>
              </dl>
              <span className="flex flex-col gap-3">
                <span aria-hidden="true" className={`block h-8 ${bwMode ? "border-y-2 border-text bg-surface-2" : "bg-bar"}`} />
                <Bar width="100%" /><Bar width="92%" /><Bar width="85%" />
              </span>
              {warrantyQr ? (
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className="size-20 shrink-0 rounded-xl border-2 border-dashed border-border" />
                  <div className="flex max-w-[260px] flex-col gap-1 text-caption text-text-3">
                    <b className="text-body text-text">{t("warranty")}</b>
                    <span>{t("qrNote")}</span>
                  </div>
                </div>
              ) : null}
              <footer className="flex flex-col gap-1 border-t-2 border-text pt-3 text-caption text-text-3">
                <b className="text-[13px] text-text">{t("terms")}</b>
                {termsLine.trim() ? <span>{termsLine.trim()}</span> : null}
                <span>{t("electronic")}</span>
              </footer>
            </div>
          </article>
        </ScaledPaper>
      </div>
    </figure>
  );
}
