"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { BarcodeScanButton } from "@/components/ds/BarcodeScanButton";
import { Button } from "@/components/ds/Button";
import { TextField } from "@/components/ds/TextField";
import { useRouter } from "@/i18n/navigation";
import { normalizeScannedSerial } from "@/lib/serial-scanner-rules";
import { displayLookupQuery, lookupHref, MAX_QUERY_LENGTH } from "./warranty-query";

/** The single search box in a compact card; submitting puts the text in `?q=` so results are a shareable page. */
export function WarrantySearchForm({ initial, resultFor }: { initial: string; resultFor?: string }) {
  const t = useTranslations("warranty");
  const router = useRouter();
  const [text, setText] = useState(initial);

  function submit(event: FormEvent) {
    event.preventDefault();
    router.push(lookupHref(text));
  }

  return (
    <div className="flex flex-col gap-4 rounded-md border border-border bg-surface p-5 sm:p-6">
      <form onSubmit={submit} role="search" className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <TextField
            id="warranty-q"
            label={t("label")}
            helper={t("hint")}
            type="search"
            dir="ltr"
            maxLength={MAX_QUERY_LENGTH}
            required
            autoComplete="off"
            placeholder={t("placeholder")}
            value={text}
            onChange={(event) => setText(normalizeScannedSerial(event.target.value))}
            wrapperClassName="flex-1"
          />
          <div className="flex items-center gap-2 sm:mb-5">
            <BarcodeScanButton
              onScan={(code) => {
                setText(displayLookupQuery(code));
                router.push(lookupHref(code));
              }}
              className="min-h-[42px]"
            />
            <Button type="submit" variant="primary" iconStart={Search} className="flex-1 sm:flex-initial">
              {t("submit")}
            </Button>
          </div>
        </div>
      </form>
      {resultFor ? (
        <p className="border-t border-border pt-3 text-body font-semibold text-text">{t("resultsFor", { query: resultFor })}</p>
      ) : null}
    </div>
  );
}
