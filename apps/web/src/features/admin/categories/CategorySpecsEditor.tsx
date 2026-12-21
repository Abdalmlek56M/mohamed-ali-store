"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { listSeparator } from "@/lib/format";
import { DataTable, type Column } from "../kit/DataTable";
import { FormMessage } from "../kit/PageHeader";
import { useSubmit } from "../kit/use-submit";
import {
  emptySpecRow,
  moveSpec,
  specRowValid,
  specRows,
  toSpecDefinitions,
  type EffectiveSpec,
  type SpecRow
} from "./category-rules";
import { saveCategorySpecs, type Category } from "./categories-api";
import { isConflict } from "@/lib/api/conflict";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, SaveIcon, TrashIcon } from "@/components/ds/icons";
import { Button, IconButton } from "../kit/Button";

const SPEC_TYPES = ["Choice", "Number", "YesNo", "Text"] as const;
const inputClass = "h-9 rounded-xl border border-border-strong bg-surface px-2 text-sm";
const checkClass = "h-4 w-4 accent-primary";

/** The read-only specs table (inherited ones, or own ones for a viewer without the manage permission). */
function ReadOnlySpecs({ rows, label, onRetry }: { rows: readonly SpecRow[]; label: string; onRetry: () => void }) {
  const t = useTranslations("admin.categories.specs");
  const locale = useLocale();
  const columns: Column<SpecRow>[] = [
    { key: "name", header: t("name"), cell: (row) => <span>{locale === "en" ? row.nameEn.trim() || row.name : row.name}<span dir="ltr" className="ms-1 font-mono text-[11px] text-text-3">{row.key}</span></span> },
    { key: "type", header: t("type"), cell: (row) => t(`types.${row.type as "Choice" | "Number" | "YesNo" | "Text"}`) },
    { key: "filter", header: t("filter"), cell: (row) => (row.isFilter ? "✓" : "") },
    { key: "compatibility", header: t("compatibility"), cell: (row) => (row.isCompatibility ? "✓" : "") }
  ];
  return <DataTable label={label} columns={columns} state={{ status: "ready", data: rows }} onRetry={onRetry} rowKey={(row) => row.id} empty={t("empty")} />;
}

/** One editable spec: its name and type on top, options or unit when the type needs them, the two switches, and the technical key tucked away. */
function SpecCard({ row, first, last, onChange, onMove, onRemove }: {
  row: SpecRow;
  first: boolean;
  last: boolean;
  onChange: (change: Partial<SpecRow>) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("admin.categories.specs");
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-1 flex-col gap-1">
          <span className="text-xs text-text-3">{t("name")}</span>
          <input value={row.name} onChange={(event) => onChange({ name: event.target.value })} placeholder={t("namePlaceholder")} className={`${inputClass} h-10`} />
        </label>
        <label className="flex min-w-40 flex-1 flex-col gap-1">
          <span className="text-xs text-text-3">{t("nameEn")}</span>
          <input dir="ltr" value={row.nameEn} onChange={(event) => onChange({ nameEn: event.target.value })} placeholder={t("nameEnPlaceholder")} className={`${inputClass} h-10`} />
        </label>
        <label className="flex w-36 flex-col gap-1">
          <span className="text-xs text-text-3">{t("type")}</span>
          <select value={row.type} onChange={(event) => onChange({ type: event.target.value })} className={`${inputClass} h-10`}>
            {SPEC_TYPES.map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}
          </select>
        </label>
        <div className="flex gap-1">
          <IconButton icon={ArrowUpIcon} label={t("moveUp")} disabled={first} onClick={() => onMove(-1)} />
          <IconButton icon={ArrowDownIcon} label={t("moveDown")} disabled={last} onClick={() => onMove(1)} />
          <IconButton icon={TrashIcon} label={t("remove")} onClick={onRemove} />
        </div>
      </div>
      {row.type === "Choice" ? (
        <label className="flex flex-col gap-1">
          <span className="text-xs text-text-3">{t("options")}</span>
          <input value={row.options} onChange={(event) => onChange({ options: event.target.value })} placeholder={t("optionsHint")} className={`${inputClass} h-10`} />
        </label>
      ) : null}
      {row.type === "Number" ? (
        <label className="flex w-36 flex-col gap-1">
          <span className="text-xs text-text-3">{t("unit")}</span>
          <input value={row.unit} onChange={(event) => onChange({ unit: event.target.value })} placeholder={t("unitHint")} className={`${inputClass} h-10`} />
        </label>
      ) : null}
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={row.isFilter} onChange={(event) => onChange({ isFilter: event.target.checked })} className={checkClass} />
          {t("filter")}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={row.isCompatibility} onChange={(event) => onChange({ isCompatibility: event.target.checked })} className={checkClass} />
          {t("compatibility")}
        </label>
      </div>
      <details className="text-xs text-text-3">
        <summary className="cursor-pointer">{t("advanced")}</summary>
        <label className="mt-2 flex w-48 flex-col gap-1">
          <span>{t("key")}</span>
          <input dir="ltr" value={row.key} onChange={(event) => onChange({ key: event.target.value })} placeholder={t("keyAuto")} className={`${inputClass} h-10 font-mono`} />
        </label>
        <p className="m-0 mt-1">{t("keyHint")}</p>
      </details>
    </li>
  );
}

/** The category's own specs (editable) below the inherited read-only ones. */
export function CategorySpecsEditor({ category, effective, canManage, onSaved, onStale }: {
  category: Category;
  effective: readonly EffectiveSpec[];
  canManage: boolean;
  onSaved: (saved: Category) => void;
  onStale: () => void;
}) {
  const t = useTranslations("admin.categories.specs");
  const locale = useLocale();
  const submit = useSubmit();
  const [rows, setRows] = useState<SpecRow[]>(() => specRows(category.specs));
  const inherited = effective.filter((row) => row.inheritedFrom !== null);
  const inheritedSources = [...new Set(inherited.map((row) => row.inheritedFrom?.name ?? ""))].filter(Boolean).join(listSeparator(locale));
  const allValid = rows.every(specRowValid);

  function patch(id: string, change: Partial<SpecRow>) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...change } : row));
  }

  async function save() {
    if (!canManage || !allValid) return;
    await submit.run(async () => {
      try {
        onSaved(await saveCategorySpecs(category.id, toSpecDefinitions(rows), category.rowVersion));
      } catch (error) {
        if (isConflict(error)) onStale();
        throw error;
      }
    }, t("saved"));
  }

  return (
    <section className="flex flex-col gap-3 border-t border-border pt-4">
      <div className="flex flex-col gap-0.5">
        <h3 className="m-0 text-[15px] font-bold">{t("title")}</h3>
        <p className="m-0 text-xs text-text-3">{t("inheritedNote")}</p>
      </div>
      {inherited.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="m-0 text-xs text-text-3">{inheritedSources ? t("inheritedFrom", { parent: inheritedSources }) : t("inherited")}</p>
          <ReadOnlySpecs rows={specRows(inherited.map((row) => row.spec))} label={t("inherited")} onRetry={onStale} />
        </div>
      ) : null}

      {canManage ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {rows.length === 0 ? <p className="m-0 rounded-2xl border border-dashed border-border p-4 text-sm text-text-3">{t("empty")}</p> : null}
          <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
            {rows.map((row, index) => (
              <SpecCard
                key={row.id}
                row={row}
                first={index === 0}
                last={index === rows.length - 1}
                onChange={(change) => patch(row.id, change)}
                onMove={(step) => setRows((current) => moveSpec(current, row.id, step))}
                onRemove={() => setRows((current) => current.filter((entry) => entry.id !== row.id))}
              />
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button icon={PlusIcon} onClick={() => setRows((current) => [...current, emptySpecRow()])}>{t("add")}</Button>
            <Button type="submit" variant="primary" icon={SaveIcon} loading={submit.busy} disabled={!allValid}>{t("save")}</Button>
          </div>
          <FormMessage message={submit.errors.general} />
          {submit.dialog}
        </form>
      ) : (
        <ReadOnlySpecs rows={rows} label={t("title")} onRetry={onStale} />
      )}
      <p className="m-0 text-xs text-text-3">{t("itemNote")}</p>
      <p className="m-0 text-xs text-text-3">{t("note")}</p>
    </section>
  );
}
