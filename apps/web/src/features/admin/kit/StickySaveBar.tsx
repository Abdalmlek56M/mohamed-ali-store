"use client";

import { RotateCcw, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";

/**
 * The floating save bar of a long form: appears at the bottom while the form has unsaved edits, with Save and Reset.
 */
export function StickySaveBar({ dirty, busy, onReset }: { dirty: boolean; busy: boolean; onReset: () => void }) {
  const t = useTranslations("admin.kit.saveBar");
  if (!dirty && !busy) return null;
  return (
    <div
      role="region"
      aria-label={t("label")}
      className="sticky bottom-3 z-20 -mx-1 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface p-3.5 shadow-lg ring-1 ring-border-strong/70 max-md:bottom-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      <span className="flex items-center gap-2 text-body font-semibold text-text">
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
        {t("unsaved")}
      </span>
      <span className="flex items-center gap-2">
        <Button variant="ghost" size="sm" iconStart={RotateCcw} disabled={busy} onClick={onReset}>
          {t("reset")}
        </Button>
        <Button type="submit" variant="primary" size="sm" iconStart={Save} loading={busy}>
          {t("save")}
        </Button>
      </span>
    </div>
  );
}
