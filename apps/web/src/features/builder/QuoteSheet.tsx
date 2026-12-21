"use client";

import { previousLineAmount } from "../product/offer-rules";
import { BRAND_NAME } from "@/lib/seo/brand";
import { Check, Copy, Download, Pencil, Printer, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ApiError, unwrap, type Schemas } from "@mas/api-client";
import { Badge } from "@/components/ds/Badge";
import { BrandLogo } from "@/components/ds/BrandLogo";
import { Button } from "@/components/ds/Button";
import { EmptyState } from "@/components/ds/EmptyState";
import { tierText } from "../product/price-options";
import { Price } from "@/components/ds/Price";
import { Skeleton } from "@/components/ds/Skeleton";
import { BAR_CONTAINER, cx } from "@/components/ds/variants";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";
import { parseCondition } from "@/lib/condition";
import { formatDateTimeFull, formatEgp } from "@/lib/format";
import { copyQuotePng, downloadQuotePng, renderQuotePng } from "./quote-png";
import { parseUsage } from "@/lib/usage";
import { builderPath, type PartInput } from "./builder-state";
import type { Evaluation } from "./builder-summary";
import { buildStatus, pieceCount } from "./builder-view-rules";
import { ConditionTag } from "./ConditionTag";
import { IssueList } from "./IssueList";
import { withoutPowerIssues } from "./issue-text";
import { quoteMatchesCheck, savedPartsForQuote } from "./quote-rules";
import { PartPhoto } from "./PartPhoto";

type Quote = Schemas["QuoteDocument"];
type Outcome =
  | { status: "ready"; document: Quote; evaluation: Evaluation; parts: PartInput[] }
  | { status: "changed" | "unavailable" }
  | { status: "failed" };

const CONFLICT = 409;

/** Prices a build into a quote: from explicit parts or from a saved build (its name and usage carry over). The check supplies the photos and the compatibility. */
async function loadQuote(parts: PartInput[], saved: string | null): Promise<Outcome> {
  try {
    const api = browserApi();
    const source = saved ? await required(unwrap(api.GET("/api/v1/builder/saved/{token}", { params: { path: { token: saved } } }))) : null;
    const quoteParts = source ? savedPartsForQuote(source.evaluation) : parts;
    if (!quoteParts) return { status: "unavailable" };
    const [document, evaluation] = await Promise.all([
      required(unwrap(api.POST("/api/v1/builder/quote", { body: { name: source?.name ?? null, usage: source?.usage ?? null, parts: quoteParts } }))),
      required(unwrap(api.POST("/api/v1/builder/check", { body: { parts: quoteParts } })))
    ]);
    if (!quoteMatchesCheck(quoteParts, document.quote, evaluation)) return { status: "changed" };
    return { status: "ready", document, evaluation, parts: quoteParts };
  } catch (error) {
    return error instanceof ApiError && (error.status === CONFLICT || error.status === 404) ? { status: "unavailable" } : { status: "failed" };
  }
}

interface QuoteSheetProps {
  parts: PartInput[];
  saved: string | null;
  slotNames: Readonly<Record<string, string>>;
  specNames: Readonly<Record<string, string>>;
  /** The store's domain, shown under the sheet ("" when not set). */
  domain: string;
}

/** The quote as a clean read-only sheet: the store's mark, the build's name, whether the parts fit, one row per part with its photo and price, and the total. It prints on A4 in light colours whatever the page theme. */
export function QuoteSheet({ parts, saved, slotNames, specNames, domain }: QuoteSheetProps) {
  const t = useTranslations("builder.quote");
  const ts = useTranslations("builder.summary");
  const conditions = useTranslations("common.condition");
  const td = useTranslations("ds");
  const tu = useTranslations("usage");
  const locale = useLocale();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [pngCopied, setPngCopied] = useState(false);
  const [pngBusy, setPngBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadQuote(parts, saved).then((result) => {
      if (!cancelled) setOutcome(result);
    });
    return () => {
      cancelled = true;
    };
  }, [parts, saved]);

  if (outcome === null) {
    return (
      <div role="status" aria-label={t("loading")} className={cx(BAR_CONTAINER, "flex max-w-4xl flex-col gap-4 py-8")}>
        <Skeleton className="h-96 w-full rounded-md" />
      </div>
    );
  }
  if (outcome.status !== "ready") {
    const recoveryHref = saved ? `/builder?saved=${encodeURIComponent(saved)}` : parts.length > 0 ? builderPath(parts) : "/builder";
    return (
      <div className={cx(BAR_CONTAINER, "max-w-4xl py-8")}>
        <EmptyState
          className="rounded-md border border-border bg-surface"
          icon={TriangleAlert}
          title={t(outcome.status)}
          action={
            <Button href={recoveryHref} variant="outline">
              {t("backToBuilder")}
            </Button>
          }
        />
      </div>
    );
  }

  const { quote } = outcome.document;
  const pricedOn = t("pricedOn", { date: formatDateTimeFull(quote.pricedAtUtc, locale) });
  const usage = parseUsage(quote.usage);
  const status = buildStatus(outcome.evaluation);
  const partOf = new Map(outcome.evaluation.parts.map((part) => [part.item.code, part]));

  async function exportPng(mode: "copy" | "download") {
    if (pngBusy) return;
    setPngBusy(true);
    try {
      const count = pieceCount(quote.lines);
      const blob = await renderQuotePng({
        locale,
        storeName: BRAND_NAME,
        documentLabel: t("document"),
        title: quote.title || t("label"),
        dateText: pricedOn,
        partsSummary: `${ts("parts")} ${count}`,
        itemHeader: t("item"),
        qtyHeader: t("quantity"),
        priceHeader: t("price"),
        totalLabel: t("total"),
        totalText: formatEgp(quote.total, locale),
        validityText: t("validity"),
        ctaText: t("cta"),
        domain,
        rows: quote.lines.map((line) => {
          const part = line.code ? partOf.get(line.code) : undefined;
          const condition = parseCondition(line.condition);
          return {
            slot: part ? (slotNames[part.slot] ?? part.slot) : "",
            name: line.name,
            condition: condition === "New" ? td("new") : condition === "Used" ? td("used") : null,
            quantity: line.quantity,
            priceText: formatEgp(line.lineTotal, locale)
          };
        })
      });
      const filename = "mohamed-ali-quote.png";
      if (mode === "download") {
        downloadQuotePng(blob, filename);
      } else {
        const result = await copyQuotePng(blob, filename);
        if (result === "copied") {
          setPngCopied(true);
          window.setTimeout(() => setPngCopied(false), 2500);
        }
      }
    } finally {
      setPngBusy(false);
    }
  }

  return (
    <div data-print-document className={cx(BAR_CONTAINER, "flex max-w-4xl flex-col gap-4 py-6 md:py-8 print:max-w-none print:p-0")}>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Button href={builderPath(outcome.parts)} variant="ghost" iconStart={Pencil}>
          {t("backToBuilder")}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" iconStart={pngCopied ? Check : Copy} loading={pngBusy} onClick={() => void exportPng("copy")}>
            {pngCopied ? t("copiedPng") : t("copyPng")}
          </Button>
          <Button variant="outline" iconStart={Download} loading={pngBusy} onClick={() => void exportPng("download")}>
            {t("downloadPng")}
          </Button>
          <Button iconStart={Printer} onClick={() => window.print()}>
            {t("print")}
          </Button>
        </div>
      </div>
      <article data-theme="light" className="flex flex-col overflow-hidden rounded-md border border-border bg-surface text-text shadow-xs print:block print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b-4 border-primary bg-bar px-5 py-5 text-on-bar sm:px-8 sm:py-6 print:px-4 print:py-2.5">
          <div className="flex flex-col gap-1.5">
            <BrandLogo size="md" />
            {domain ? (
              <span dir="ltr" className="text-caption opacity-75">
                {domain}
              </span>
            ) : null}
          </div>
          <div className="flex flex-col gap-1 text-start sm:text-end">
            <p className="font-display text-h2 uppercase tracking-wide">{t("document")}</p>
            <time className="text-small opacity-80" dateTime={quote.pricedAtUtc}>{pricedOn}</time>
          </div>
        </header>
        <div className="flex flex-col gap-3 border-b border-border bg-surface-2/60 px-5 py-4 sm:px-8 print:px-4 print:py-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 dir="auto" className="min-w-0 font-display text-h2 [overflow-wrap:anywhere]">
              <bdi>{quote.title || t("label")}</bdi>
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              {usage ? <Badge tone="brand">{tu(usage)}</Badge> : null}
              <span className="text-small text-text-2">
                {ts("parts")} <bdi className="font-price tabular-nums">{pieceCount(quote.lines)}</bdi>
              </span>
              {status !== "none" ? (
                <Badge tone={status === "ok" ? "success" : status === "warning" ? "warning" : "danger"} icon={status === "ok" ? Check : TriangleAlert}>
                  {ts(`status.${status}`)}
                </Badge>
              ) : null}
            </div>
          </div>
          <IssueList issues={withoutPowerIssues(outcome.evaluation.issues)} slotNames={slotNames} specNames={specNames} />
        </div>
        <div className="px-5 py-5 sm:px-8 print:px-0 print:py-3">
          <div className="overflow-x-auto rounded-sm border border-border print:overflow-visible print:rounded-none">
            <table className="w-full border-collapse text-start">
              <thead className="border-b border-border bg-surface-2 text-caption font-semibold uppercase tracking-wide text-text-2 [display:table-header-group]">
                <tr>
                  <th scope="col" className="hidden w-10 px-2.5 py-2.5 text-center sm:table-cell">
                    #
                  </th>
                  <th scope="col" className="px-2.5 py-2.5 text-start sm:px-3">
                    {t("item")}
                  </th>
                  <th scope="col" className="w-12 px-2 py-2.5 text-center sm:w-16 sm:px-3">
                    {t("quantity")}
                  </th>
                  <th scope="col" className="px-2.5 py-2.5 text-end sm:px-3">
                    {t("price")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {quote.lines.map((line, index) => {
                  const part = line.code ? partOf.get(line.code) : undefined;
                  const condition = parseCondition(line.condition);
                  return (
                    <tr key={`${line.code}-${line.name}`} className="break-inside-avoid border-b border-border align-middle last:border-b-0 even:bg-surface-2/40 [page-break-inside:avoid]">
                      <td className="hidden px-2.5 py-3 text-center font-price text-caption text-text-3 tabular-nums sm:table-cell print:py-1">
                        {String(index + 1).padStart(2, "0")}
                      </td>
                      <td className="px-2 py-2.5 sm:px-3 sm:py-3 print:py-1">
                        <div className="flex items-center gap-2.5 sm:gap-3 print:gap-2">
                          <PartPhoto storageKey={part?.item.thumbnailStorageKey ?? null} sizes="56px" className="hidden size-12 shrink-0 rounded-sm sm:block sm:size-14 print:size-8" />
                          <div className="flex min-w-0 flex-col gap-1 print:gap-0">
                            {part ? <span className="text-caption text-text-3 print:text-[10px]">{slotNames[part.slot] ?? part.slot}</span> : null}
                            <span dir="auto" className="text-body font-medium [overflow-wrap:anywhere] print:text-small">
                              <bdi>{line.name}</bdi>
                            </span>
                            {part && <span dir="auto" className="break-words text-caption text-text-2 empty:hidden">{tierText(part.item.priceLabels, outcome.evaluation.priceOption, locale)}</span>}
                            {condition ? (
                              <>
                                <span className="print:hidden"><ConditionTag condition={condition} /></span>
                                <span className="hidden text-caption print:block">{conditions(condition)}</span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-center font-price tabular-nums sm:px-3 sm:py-3 print:py-1">{line.quantity}</td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-end sm:px-3 sm:py-3 print:py-1">
                        <Price amount={line.lineTotal} previousAmount={previousLineAmount(line)} size="md" className="items-end" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="flex break-inside-avoid flex-col gap-5 px-5 pb-6 sm:px-8 print:px-0 print:pb-0 [page-break-inside:avoid]">
          <div className="ms-auto flex w-full flex-col gap-2 rounded-sm border border-border border-s-4 border-s-primary bg-primary-soft/35 p-4 sm:max-w-sm">
            <div className="flex items-center justify-between gap-4 text-small text-text-2">
              <span>{ts("parts")}</span>
              <span className="font-price tabular-nums">{pieceCount(quote.lines)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-t border-border pt-2">
              <span className="font-display text-h3">{t("total")}</span>
              <Price amount={quote.total} size="xl" className="items-end" />
            </div>
          </div>
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-caption text-text-2">
            <div className="flex flex-col gap-0.5">
              <span>{t("validity")}</span>
              <span>{t("cta")}</span>
            </div>
            {domain ? (
              <span dir="ltr" className="font-semibold text-text">
                {domain}
              </span>
            ) : null}
          </footer>
        </div>
      </article>
    </div>
  );
}
