"use client";

import { Cpu, MessageCircle } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Drawer } from "@/components/ds/Drawer";
import { EmptyState } from "@/components/ds/EmptyState";
import { Skeleton } from "@/components/ds/Skeleton";
import { Link } from "@/i18n/navigation";
import { fillTemplate, NEW_TAB, siteUrl, whatsAppUrl } from "@/lib/contact";
import { BuildSummary } from "./BuildSummary";
import { BuildVisualMap } from "./BuildVisualMap";
import { MobileBuildBar } from "./MobileBuildBar";
import { OptionPicker } from "./OptionPicker";
import { SlotList, type SlotInfo } from "./SlotList";
import { partsParam, type BuilderParams } from "./builder-state";
import { nextBuildStep } from "./suggestion-rules";
import { slotIsFull, takesSeveralParts } from "./slot-limits";
import { useBuilder } from "./use-builder";
import { BuildToolbar } from "./BuildToolbar";

interface BuilderAppProps {
  start: BuilderParams;
  slots: SlotInfo[];
  specNames: Record<string, string>;
  whatsApp: { number: string | null; template: string };
  /** The store's domain, for the public link in the WhatsApp message. */
  domain: string | null;
  /** The warranty label shows only while the shop shows warranty to customers. */
  warrantyVisible: boolean;
  /** Saving and sharing the build (`Save & Share`) shows only while the store allows build sharing. */
  buildSharingEnabled: boolean;
}

/** The map and list edit the same URL-backed selection through a single responsive drawer. */
export function BuilderApp({ start, slots, specNames, whatsApp, domain, warrantyVisible, buildSharingEnabled }: BuilderAppProps) {
  const t = useTranslations("builder");
  const b = useBuilder(start);
  const [list, setList] = useState(false);
  const [openSlot, setChosen] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const slotNames = Object.fromEntries(slots.map((entry) => [entry.slot, entry.name]));
  const filled = b.evaluation.parts.map((part) => part.slot);
  const [budget, setBudget] = useState("");
  const { slot: next, repair } = nextBuildStep(slots, b.evaluation);
  const current = b.evaluation.parts.filter((part) => part.slot === openSlot);

  if (!b.ready) {
    return (
      <div role="status" aria-label={t("opening")} className="flex flex-col gap-3">
        <Skeleton className="h-20 w-full rounded-md" />
        <Skeleton className="h-20 w-full rounded-md" />
        <Skeleton className="h-20 w-full rounded-md" />
      </div>
    );
  }
  if (slots.length === 0) {
    return (
      <EmptyState
        className="rounded-md border border-border bg-surface"
        icon={Cpu}
        title={t("noSlots")}
        description={t("noSlotsBody")}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {whatsApp.number ? (
              <Button href={whatsAppUrl(whatsApp.number, fillTemplate(whatsApp.template, {}))} {...NEW_TAB} variant="whatsapp" iconStart={MessageCircle}>
                {t("noSlotsWhatsApp")}
              </Button>
            ) : null}
            <Button href="/builds" variant="outline">
              {t("noSlotsBuilds")}
            </Button>
          </div>
        }
      />
    );
  }

  function pick(slot: string, code: string, available?: number) {
    b.pick(slot, code, available);
    if (!takesSeveralParts(slot)) setChosen(null);
  }

  function jumpToSlot(slot: string) {
    setSummaryOpen(false);
    setChosen(slot);
  }

  const picker =
    openSlot === null ? null : (
      <OptionPicker
        key={openSlot}
        slot={openSlot}
        partsKey={partsParam(b.parts)}
        selectedCodes={new Set(b.parts.map((part) => part.code))}
        filledSlots={filled}
        budget={budget}
        evaluation={b.checking || b.checkFailed ? null : b.evaluation}
        currentPrice={!takesSeveralParts(openSlot) && !b.checking && !b.checkFailed ? current[0]?.unitPrice : undefined}
        slotFull={slotIsFull(openSlot, b.evaluation.parts.filter((part) => part.slot === openSlot))}
        slotNames={slotNames}
        specNames={specNames}
        warrantyVisible={warrantyVisible}
        onPick={(code, available) => pick(openSlot, code, available)}
      />
    );
  const summary = {
    evaluation: b.evaluation,
    parts: b.parts,
    checking: b.checking,
    checkFailed: b.checkFailed,
    onRetry: b.retryCheck,
    slotCount: slots.length,
    slotNames,
    specNames,
    onSelectSlot: jumpToSlot,
    whatsApp,
    sharingEnabled: buildSharingEnabled,
    shared: b.share,
    fallbackLink: siteUrl(domain, b.path),
    builderPath: b.path,
    onCopyLink: b.copyLink,
    name: b.name,
    onNameChange: b.setName,
    visibility: b.visibility,
    onVisibilityChange: b.setVisibility,
    shareFailed: b.shareFailed
  };

  return (
    <div className="flex flex-col gap-5 pb-28 lg:pb-0">
      {b.openFailed ? <Alert tone="warning">{t("openFailed")}</Alert> : null}
      {b.unmatched.length > 0 ? (
        <Alert tone="warning" title={t("unmatched")}>
          <ul className="list-disc ps-5">
            {b.unmatched.map((part) => (
              <li key={`${part.modelName}-${part.condition}`} dir="auto">
                <bdi>{part.modelName}</bdi>
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {b.evaluation.missingCodes.length > 0 ? (
        <Alert
          tone="warning"
          title={t("missing")}
          action={
            <Button variant="outline" size="sm" onClick={() => b.evaluation.missingCodes.forEach((code) => b.remove(code))}>
              {t("removeMissing")}
            </Button>
          }
        />
      ) : null}
      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
          <BuildToolbar budget={budget} setBudget={setBudget} repair={repair} list={list} onList={setList} total={b.checking || b.checkFailed ? null : b.evaluation.total}
            next={next ? slotNames[next] ?? null : null} onNext={() => next && jumpToSlot(next)} />
          {!list ? <BuildVisualMap nextSlot={!b.checking && !b.checkFailed ? next : null} slots={slots} evaluation={b.evaluation} openSlot={openSlot} onSelectSlot={jumpToSlot} /> : (
          <SlotList
            slots={slots}
            evaluation={b.evaluation}
            openSlot={openSlot}
            followOpen={false}
            warrantyVisible={warrantyVisible}
            onToggle={(slot) => setChosen(openSlot === slot ? null : slot)}
            onClear={b.clear}
            onRemove={b.remove}
            onQuantity={b.changeQuantity}
            picker={null}
          />)}
          <p className="text-small text-text-2">
            {t("help")}{" "}
            <Link href="/#recommend" className="font-medium text-link hover:text-primary-hover">
              {t("helpLink")}
            </Link>
          </p>
        </div>
        <aside aria-label={t("summary.label")} className="hidden w-full rounded-2xl border border-border/70 bg-surface p-5 shadow-sm lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:w-96 lg:shrink-0 lg:overflow-y-auto">
          <BuildSummary {...summary} />
        </aside>
      </div>
      <MobileBuildBar
        evaluation={b.evaluation}
        slotCount={slots.length}
        slotNames={slotNames}
        whatsApp={whatsApp}
        shareLink={(buildSharingEnabled ? b.share?.url : null) ?? summary.fallbackLink}
        checking={b.checking}
        checkFailed={b.checkFailed}
        onRetry={b.retryCheck}
        onOpenSummary={() => setSummaryOpen(true)}
      />
      <Drawer wide open={openSlot !== null} onClose={() => setChosen(null)} title={t("options.title", { slot: slotNames[openSlot ?? ""] ?? "" })}>
        {current.length > 0 ? (
          <div className="mb-4">
            <SlotList slots={slots.filter((entry) => entry.slot === openSlot)} evaluation={b.evaluation}
              openSlot={openSlot} followOpen={false} warrantyVisible={warrantyVisible} insideDrawer
              onToggle={() => setChosen(null)} onClear={b.clear} onRemove={b.remove} onQuantity={b.changeQuantity} picker={null} />
          </div>
        ) : null}
        {picker}
      </Drawer>
      <Drawer open={summaryOpen} onClose={() => setSummaryOpen(false)} title={t("summary.title")}>
        <BuildSummary {...summary} heading={false} onAdded={() => setSummaryOpen(false)} />
      </Drawer>
    </div>
  );
}
