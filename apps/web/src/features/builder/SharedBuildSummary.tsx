"use client";

import { Check, Copy, FileText, MessageCircle, Pencil, ShoppingCart } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Schemas } from "@mas/api-client";
import { Button } from "@/components/ds/Button";
import { fillTemplate, NEW_TAB, whatsAppUrl } from "@/lib/contact";
import { formatEgp } from "@/lib/format";
import { BuildFacts } from "./BuildFacts";
import { SaveBuildButton } from "./SaveBuildButton";
import { partsSummaryText } from "./builder-summary";
import { useAddAll } from "./use-add-all";

interface SharedBuildSummaryProps {
  token: string;
  evaluation: Schemas["BuilderEvaluation"];
  slotNames: Readonly<Record<string, string>>;
  specNames: Readonly<Record<string, string>>;
  whatsApp: { number: string | null; template: string };
  /** The public link of this page for the WhatsApp message ("" when the store has no domain set). */
  pageUrl: string;
  /** False for the build's own owner: it is already in their account. */
  canSave: boolean;
}

/** The total, the compatibility check and what a visitor can do with someone else's build: order it, change it, ask about it, copy it. */
export function SharedBuildSummary({ token, evaluation, slotNames, specNames, whatsApp, pageUrl, canSave }: SharedBuildSummaryProps) {
  const t = useTranslations("builder.summary");
  const ta = useTranslations("builder.actions");
  const ts = useTranslations("sharedBuild");
  const td = useTranslations("ds");
  const locale = useLocale();
  const addAll = useAddAll(evaluation);
  const [copied, setCopied] = useState(false);
  const message = [
    fillTemplate(whatsApp.template, { item: ta("whatsAppItem"), price: formatEgp(evaluation.total, locale), link: pageUrl }) || ta("whatsAppFallback"),
    partsSummaryText(evaluation.parts, slotNames, (condition) => (condition === "New" ? td("new") : td("used")))
  ].join("\n");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The clipboard can be blocked; the address bar still has the link.
    }
  }

  return (
    <aside aria-label={t("label")} className="flex w-full flex-col gap-4 rounded-md border border-border bg-surface p-4 lg:sticky lg:top-24 lg:w-96 lg:shrink-0">
      <BuildFacts evaluation={evaluation} slotNames={slotNames} specNames={specNames} />
      <div className="flex flex-col gap-2">
        <Button size="lg" iconStart={ShoppingCart} disabled={!evaluation.canOrder} onClick={addAll} fullWidth>
          {ta("addAll")}
        </Button>
        {!evaluation.canOrder ? <p className="text-small text-warning">{ta("cannotOrder")}</p> : null}
        {canSave ? <SaveBuildButton token={token} /> : null}
        <Button href={`/builder/quote?saved=${encodeURIComponent(token)}`} {...NEW_TAB} variant="outline" iconStart={FileText} disabled={!evaluation.canOrder} fullWidth>
          {ta("quote")}
        </Button>
        <Button href={`/builder?saved=${encodeURIComponent(token)}`} variant="outline" iconStart={Pencil} fullWidth>
          {ts("edit")}
        </Button>
        {whatsApp.number ? (
          <Button href={whatsAppUrl(whatsApp.number, message)} {...NEW_TAB} variant="whatsapp" iconStart={MessageCircle} fullWidth>
            {ta("whatsApp")}
          </Button>
        ) : null}
        <Button variant="outline" iconStart={copied ? Check : Copy} onClick={() => void copyLink()} fullWidth>
          {copied ? ts("copied") : ta("copyLink")}
        </Button>
        <p className="pt-1 text-caption text-text-3">{ta("note")}</p>
      </div>
    </aside>
  );
}
