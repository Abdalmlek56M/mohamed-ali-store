"use client";

import { Package, Repeat, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { ChoiceTile } from "@/components/ds/ChoiceTile";
import { IconButton } from "@/components/ds/IconButton";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import { PART_CONDITIONS, PART_TYPES, type OfferedPart, type PartType } from "./services-data";

export type SellPart = OfferedPart & { key: number };

interface SellPartFieldsProps {
  part: SellPart;
  index: number;
  /** How many parts the form holds, to show the remove button only when there is more than one. */
  count: number;
  /** The model is required: show its message when the form was submitted with it empty. */
  modelError: boolean;
  onChange: (fields: Partial<OfferedPart>) => void;
  onRemove: () => void;
}

/** One offered part: type, model, condition and how long it was owned; the remove icon appears from the second part. */
export function SellPartFields({ part, index, count, modelError, onChange, onRemove }: SellPartFieldsProps) {
  const t = useTranslations("services.sell.form");

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-4">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <span className="text-body font-semibold text-text">{t("partNumber", { number: index + 1 })}</span>
        {count > 1 ? (
          <IconButton
            icon={Trash2}
            label={t("removePart", { number: index + 1 })}
            variant="ghost"
            size="sm"
            onClick={onRemove}
          />
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label={t("partType")}
          name={`partType-${part.key}`}
          value={part.type}
          onChange={(event) => onChange({ type: event.target.value as PartType })}
        >
          {PART_TYPES.map((value) => (
            <option key={value} value={value}>
              {t(`partTypes.${value}`)}
            </option>
          ))}
        </Select>
        <TextField
          label={t("model")}
          name={`model-${part.key}`}
          value={part.model}
          onChange={(event) => onChange({ model: event.target.value })}
          placeholder={t("modelPlaceholder")}
          autoComplete="off"
          required
          error={modelError ? t("errors.model") : undefined}
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-small font-medium text-text">{t("condition")}</span>
          <div role="radiogroup" aria-label={t("condition")} className="grid grid-cols-2 gap-2">
            {PART_CONDITIONS.map((condition) => (
              <ChoiceTile
                key={condition}
                name={`condition-${part.key}`}
                value={condition}
                icon={condition === "New" ? Package : Repeat}
                title={t(`conditions.${condition}`)}
                checked={part.condition === condition}
                onChange={() => onChange({ condition })}
              />
            ))}
          </div>
        </div>
        <TextField
          label={t("ownedFor")}
          name={`ownedFor-${part.key}`}
          value={part.ownedFor}
          onChange={(event) => onChange({ ownedFor: event.target.value })}
          placeholder={t("ownedForPlaceholder")}
        />
      </div>
    </div>
  );
}
