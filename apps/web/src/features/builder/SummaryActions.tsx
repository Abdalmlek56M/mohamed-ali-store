"use client";

import { FileText, MessageCircle, Share2, ShoppingCart } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { fillTemplate, NEW_TAB, whatsAppUrl } from "@/lib/contact";
import { formatEgp } from "@/lib/format";
import { partsSummaryText, type Evaluation } from "./builder-summary";
import { quotePath, type PartInput } from "./builder-state";
import { ShareDialog } from "./ShareDialog";
import { useAddAll } from "./use-add-all";

type ShareProps = Omit<ComponentProps<typeof ShareDialog>, "open" | "onClose" | "canShare">;

interface SummaryActionsProps extends ShareProps {
  evaluation: Evaluation;
  onAdded?: () => void;
  parts: readonly PartInput[];
  /** Waiting for the check of the latest change: nothing can be ordered or shared yet. */
  checking: boolean;
  slotNames: Readonly<Record<string, string>>;
  whatsApp: { number: string | null; template: string };
  /** Whether the store allows saving and sharing builds; off hides "Save & Share" and WhatsApp carries the plain `?parts=` link. */
  sharingEnabled: boolean;
  /** Public `?parts=` URL of the build ("" when the store has no domain set). */
  fallbackLink: string;
}

/** Add everything to the cart, get a quote, save and share the build (while the store allows it), send it on WhatsApp, and the "this does not reserve parts" note. */
export function SummaryActions({ evaluation, onAdded, parts, checking, slotNames, whatsApp, sharingEnabled, fallbackLink, ...share }: SummaryActionsProps) {
  const t = useTranslations("builder.actions");
  const tc = useTranslations("ds");
  const locale = useLocale();
  const addAll = useAddAll(evaluation);
  const [sharing, setSharing] = useState(false);
  const hasParts = evaluation.parts.length > 0;
  const canOrder = evaluation.canOrder && !checking;
  const message = [
    fillTemplate(whatsApp.template, { item: t("whatsAppItem"), price: formatEgp(evaluation.total, locale), link: (sharingEnabled ? share.shared?.url : null) ?? fallbackLink }) || t("whatsAppFallback"),
    partsSummaryText(evaluation.parts, slotNames, (condition) => (condition === "New" ? tc("new") : tc("used")))
  ].join("\n");

  return (
    <div className="flex flex-col gap-2">
      <Button
        size="lg"
        iconStart={ShoppingCart}
        disabled={!canOrder}
        onClick={() => { addAll(); onAdded?.(); }}
        fullWidth
      >
        {t("addAll")}
      </Button>
      {hasParts && !canOrder && !checking ? <p className="text-small text-warning">{t("cannotOrder")}</p> : null}
      <Button href={quotePath(parts)} {...NEW_TAB} variant="outline" iconStart={FileText} disabled={!canOrder} fullWidth>
        {t("quote")}
      </Button>
      {sharingEnabled ? (
        <Button variant="outline" iconStart={Share2} disabled={!hasParts || checking} onClick={() => setSharing(true)} fullWidth>
          {t("share")}
        </Button>
      ) : null}
      {whatsApp.number && !checking ? (
        <Button href={whatsAppUrl(whatsApp.number, message)} {...NEW_TAB} variant="whatsapp" iconStart={MessageCircle} disabled={!hasParts} fullWidth>
          {t("whatsApp")}
        </Button>
      ) : null}
      <p className="pt-1 text-caption text-text-3">{t("note")}</p>
      {sharingEnabled ? <ShareDialog open={sharing} onClose={() => setSharing(false)} canShare={hasParts && !checking} {...share} /> : null}
    </div>
  );
}
