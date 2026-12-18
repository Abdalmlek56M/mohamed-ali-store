"use client";

import { Plus, Search, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ds/Badge";
import { Button } from "@/components/ds/Button";
import { Select } from "@/components/ds/Select";
import { TextField } from "@/components/ds/TextField";
import type { CustomizerSection, SectionConditionFilter, SectionLayoutStyle, SectionSourceMode } from "@/lib/storefront-layout";
import { CheckField } from "../settings/CheckField";
import { searchStoreItemsForPicker, type PickerCategory, type PickerStoreItem } from "./customizer-api";
import { MAX_MANUAL_ITEM_CODES, addManualCode, removeManualCode } from "./customizer-rules";

interface SectionInspectorProps {
  section: CustomizerSection;
  categories: readonly PickerCategory[];
  onChange: (patch: Partial<CustomizerSection>) => void;
  onDelete?: () => void;
}

function flattenCategories(nodes: readonly PickerCategory[], prefix = ""): { slug: string; labelAr: string; labelEn: string }[] {
  const out: { slug: string; labelAr: string; labelEn: string }[] = [];
  for (const node of nodes) {
    if (!node.isEffectivelyActive) continue;
    const labelAr = prefix ? `${prefix} / ${node.name}` : node.name;
    const labelEn = prefix ? `${prefix} / ${node.nameEn || node.name}` : (node.nameEn || node.name);
    out.push({ slug: node.slug, labelAr, labelEn });
    if (node.children?.length) {
      out.push(...flattenCategories(node.children, labelAr));
    }
  }
  return out;
}

/** Inspector for editing a custom productCollection section (source mode, manual picker, item count, columns, layout). */
export function SectionInspector({ section, categories, onChange, onDelete }: SectionInspectorProps) {
  const t = useTranslations("admin.customizer");
  const locale = useLocale();
  const isAr = locale === "ar";
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<PickerStoreItem[]>([]);
  const flatCategories = flattenCategories(categories);

  async function runSearch() {
    setSearching(true);
    try {
      setResults(await searchStoreItemsForPicker(query));
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-3 rounded-md border border-border bg-surface-2 p-3">
      <div className="grid gap-2.5 sm:grid-cols-2">
        <CheckField
          label={t("section.visibleDesktop")}
          checked={section.visible}
          onChange={(visible) => onChange({ visible })}
        />
        <CheckField
          label={t("section.visibleMobile")}
          checked={section.mobileVisible}
          onChange={(mobileVisible) => onChange({ mobileVisible })}
        />
      </div>

      {section.type === "productCollection" ? (
        <>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <TextField
              label={t("section.titleAr")}
              dir="rtl"
              value={section.titleAr ?? ""}
              onChange={(event) => onChange({ titleAr: event.target.value || null })}
            />
            <TextField
              label={t("section.titleEn")}
              dir="ltr"
              value={section.titleEn ?? ""}
              onChange={(event) => onChange({ titleEn: event.target.value || null })}
            />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <Select
              label={t("section.sourceMode")}
              value={section.sourceMode}
              onChange={(event) => onChange({ sourceMode: event.target.value as SectionSourceMode })}
            >
              <option value="auto">{t("section.sources.auto")}</option>
              <option value="category">{t("section.sources.category")}</option>
              <option value="manual">{t("section.sources.manual")}</option>
            </Select>

            <Select
              label={t("section.layoutStyle")}
              value={section.layoutStyle}
              onChange={(event) => onChange({ layoutStyle: event.target.value as SectionLayoutStyle })}
            >
              <option value="rail">{t("section.layouts.rail")}</option>
              <option value="grid">{t("section.layouts.grid")}</option>
              <option value="compact">{t("section.layouts.compact")}</option>
            </Select>
          </div>

          {section.sourceMode === "category" ? (
            <Select
              label={t("section.category")}
              value={section.categorySlug ?? ""}
              onChange={(event) => onChange({ categorySlug: event.target.value || null })}
            >
              <option value="">{t("section.pickCategory")}</option>
              {flatCategories.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {isAr ? cat.labelAr : cat.labelEn}
                </option>
              ))}
            </Select>
          ) : null}

          {section.sourceMode !== "manual" ? (
            <Select
              label={t("section.condition")}
              value={section.condition}
              onChange={(event) => onChange({ condition: event.target.value as SectionConditionFilter })}
            >
              <option value="all">{t("section.conditions.all")}</option>
              <option value="New">{t("section.conditions.New")}</option>
              <option value="Used">{t("section.conditions.Used")}</option>
            </Select>
          ) : (
            <div className="flex flex-col gap-2 rounded-sm border border-border bg-surface p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption font-semibold text-text-2">
                  {t("section.manualItems", { count: section.itemCodes.length, max: MAX_MANUAL_ITEM_CODES })}
                </span>
              </div>

              {section.itemCodes.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {section.itemCodes.map((code) => (
                    <span
                      key={code}
                      dir="ltr"
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2 py-0.5 font-mono text-caption text-text"
                    >
                      {code}
                      <button
                        type="button"
                        aria-label={t("section.removeItem", { code })}
                        onClick={() => onChange({ itemCodes: removeManualCode(section.itemCodes, code) })}
                        className="rounded-full p-0.5 text-text-3 hover:bg-surface-3 hover:text-danger"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="m-0 text-caption text-text-3">{t("section.manualEmpty")}</p>
              )}

              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <TextField
                    label={t("section.searchItems")}
                    value={query}
                    placeholder={t("section.searchPlaceholder")}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void runSearch();
                      }
                    }}
                  />
                </div>
                <Button type="button" variant="outline" size="sm" iconStart={Search} loading={searching} onClick={() => void runSearch()}>
                  {t("section.search")}
                </Button>
              </div>

              {results.length > 0 ? (
                <ul className="m-0 flex max-h-44 list-none flex-col gap-1 overflow-y-auto p-0">
                  {results.map((item) => {
                    const added = section.itemCodes.some((c) => c.toLowerCase() === item.code.toLowerCase());
                    return (
                      <li key={item.code} className="flex items-center justify-between gap-2 rounded-xs border border-border/60 bg-surface-2/60 px-2 py-1.5 text-small">
                        <div className="min-w-0 flex-1">
                          <p className="m-0 truncate font-medium text-text">{item.modelName}</p>
                          <span dir="ltr" className="font-mono text-caption text-text-3">{item.code}</span>
                        </div>
                        {added ? (
                          <Badge tone="success">{t("section.added")}</Badge>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            iconStart={Plus}
                            disabled={section.itemCodes.length >= MAX_MANUAL_ITEM_CODES}
                            onClick={() => onChange({ itemCodes: addManualCode(section.itemCodes, item.code) })}
                          >
                            {t("section.addItem")}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-3">
            <TextField
              label={t("section.itemLimit")}
              type="number"
              dir="ltr"
              min={2}
              max={24}
              value={String(section.itemLimit)}
              onChange={(event) => {
                const n = Number.parseInt(event.target.value, 10);
                if (Number.isFinite(n)) onChange({ itemLimit: Math.max(2, Math.min(24, n)) });
              }}
            />
            <Select
              label={t("section.columnsDesktop")}
              value={String(section.columnsDesktop)}
              onChange={(event) => onChange({ columnsDesktop: Number(event.target.value) })}
            >
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
            <Select
              label={t("section.columnsMobile")}
              value={String(section.columnsMobile)}
              onChange={(event) => onChange({ columnsMobile: Number(event.target.value) })}
            >
              {[1, 2].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </div>

          {onDelete ? (
            <div className="flex justify-end pt-1">
              <Button type="button" size="sm" variant="ghost" iconStart={Trash2} onClick={onDelete} className="text-danger">
                {t("section.delete")}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
