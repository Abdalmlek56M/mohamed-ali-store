"use client";

import { ApiError } from "@mas/api-client";
import { PackageCheck, RefreshCw } from "lucide-react";
import { useCallback, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ds/Alert";
import { Button } from "@/components/ds/Button";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import { formatEgp } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { Dialog } from "../kit/Dialog";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import { fetchRelistOptions, relistReturn, type ReturnRelistResult, type ReturnStockReviewEntry } from "./stock-review-api";
import { relistPrice } from "./stock-review-rules";

export function RelistReturnDialog({ entry, onClose, onStale, onDone }: {
  entry: ReturnStockReviewEntry;
  onClose: () => void;
  onStale: () => void;
  onDone: (result: ReturnRelistResult) => void;
}) {
  const t = useTranslations("admin.inventory.stockReview");
  const locale = useLocale();
  const submit = useSubmit();
  const [templateId, setTemplateId] = useState("");
  const [priceText, setPriceText] = useState("");
  const [stale, setStale] = useState(false);
  const { state, reload } = useLoad(useCallback(() => fetchRelistOptions(entry.returnId), [entry.returnId]));
  const options = state.status === "ready" ? state.data : null;
  const templates = options ? [options.original, ...options.matches] : [];
  const template = templates.find(({ id }) => id === templateId);
  const usesListedPrice = template?.condition === "Used";
  const price = usesListedPrice ? relistPrice(String(template.price)) : relistPrice(priceText);
  const { fields, general } = submit.errors;

  return (
    <Dialog open title={t("dialogTitle")} onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={(event) => {
        event.preventDefault();
        if (!options || !template || price === null || stale || submit.busy) return;
        void submit.run(async () => {
          let response: ReturnRelistResult;
          try {
            response = await relistReturn(entry.returnId, {
              rowVersion: options.rowVersion, templateStockItemId: template.id, templateRowVersion: template.rowVersion, price
            });
          } catch (error) {
            if (error instanceof ApiError && (error.status === 404 || error.status === 409)) setStale(true);
            throw error;
          }
          onDone(response);
        }, t("toast"));
      }}>
        <div className="rounded-lg bg-primary-soft p-3">
          <p className="font-display text-h4 font-semibold text-text"><bdi className="[overflow-wrap:anywhere]">{entry.modelName}</bdi></p>
          <p className="text-small text-text-2">{t("listingHint")}</p>
        </div>
        {state.status === "loading" && <p role="status" className="text-small text-text-2">{t("loading")}</p>}
        {(state.status === "error" || stale) && (
          <Alert tone="danger" action={(
            <Button variant="outline" iconStart={RefreshCw} onClick={() => {
              setTemplateId("");
              setStale(false);
              onStale();
              reload();
            }}>{t("refresh")}</Button>
          )}>{t(stale ? "stale" : "optionsFailed")}</Alert>
        )}
        {options && !stale && (
          <>
            <Select label={t("template")} value={templateId} onChange={(event) => setTemplateId(event.target.value)}
              required error={fields.templateStockItemId}>
              <option value="">{t("chooseTemplate")}</option>
              {templates.map((item) => (
                <option key={item.id} value={item.id}>
                  {t(item.id === options.original.id ? "originalOption" : "usedOption", { code: item.code, model: item.modelName })}
                </option>
              ))}
            </Select>
            {usesListedPrice ? (
              <div className="rounded-lg bg-surface-2 p-3">
                <p className="text-small font-medium text-text-2">{t("listedPrice")}</p>
                <p className="font-price text-h3 font-bold text-text">{formatEgp(template.price, locale)}</p>
                <p className="text-small text-text-2">{t("separatePriceHint")}</p>
                {price === null && <FormMessage message={t("invalidListedPrice")} />}
              </div>
            ) : template && (
              <TextField label={t("price")} value={priceText} onChange={(event) => setPriceText(event.target.value)}
                dir="ltr" inputMode="decimal" required helper={t("priceHint")}
                error={priceText.trim() && price === null ? t("priceHint") : fields.price} />
            )}
          </>
        )}
        {!stale && state.status === "ready" && <FormMessage message={general} />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" iconStart={PackageCheck} loading={submit.busy} disabled={!template || price === null || stale}>
            {t(usesListedPrice ? "confirmListedPrice" : "confirm")}
          </Button>
        </div>
      </form>
      {submit.dialog}
    </Dialog>
  );
}
