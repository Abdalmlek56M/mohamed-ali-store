"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button, IconButton } from "@/components/ui/Button";
import { ChevronDownIcon, CloseIcon, FilterIcon } from "@/components/ui/icons";
import { useDismiss } from "@/lib/hooks/use-dismiss";

export interface FilterGroupMenu {
  id: string;
  label: string;
  activeCount?: number;
  content: ReactNode;
}

export interface ActiveFilterPill {
  id: string;
  label: string;
  onRemove: () => void;
}

export interface SortOption {
  value: string;
  label: string;
}

export interface FilterBarProps {
  groups: readonly FilterGroupMenu[];
  activePills?: readonly ActiveFilterPill[];
  onClearAll?: () => void;
  resultCountText: string;
  sortValue?: string;
  sortOptions?: readonly SortOption[];
  onSortChange?: (next: string) => void;
  sortLabel?: string;
  applyLabel?: string;
}

/**
 * Counter FilterBar (`brief.md §4`):
 * - Desktop: horizontal bar across the top — each filter is a button opening a compact panel directly under it;
 *   active filters sit as removable pills in the same bar; result count and sort sit at the end.
 * - Phone: one "تصفية" button opens a full-screen (`100dvh`) filter page.
 */
export function FilterBar({
  groups,
  activePills = [],
  onClearAll,
  resultCountText,
  sortValue,
  sortOptions,
  onSortChange,
  sortLabel,
  applyLabel
}: FilterBarProps) {
  const t = useTranslations("catalog.filters");
  const tc = useTranslations("common");
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [mobileFullOpen, setMobileFullOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const closePopover = useCallback(() => setOpenGroupId(null), []);
  useDismiss(barRef, openGroupId !== null, closePopover);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (mobileFullOpen && !dialog.open) dialog.showModal();
    if (!mobileFullOpen && dialog.open) dialog.close();
    document.body.style.overflow = mobileFullOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileFullOpen]);

  const totalActive = activePills.length;

  return (
    <>
      <div ref={barRef} className="flex flex-wrap items-center gap-2 border-y border-line py-2.5">
        {/* Phone: single "تصفية" button opening full-screen filter view */}
        <button
          type="button"
          onClick={() => setMobileFullOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-line-strong bg-panel px-3 text-xs font-bold text-fg transition-colors duration-150 hover:border-blue md:hidden"
        >
          <FilterIcon size={15} />
          <span>{t("open")}</span>
          {totalActive > 0 ? (
            <span className="price-num rounded-[4px] bg-blue px-1.5 py-0.5 text-[11px] font-extrabold leading-none text-on-blue">
              {totalActive}
            </span>
          ) : null}
        </button>

        {/* Desktop: individual filter dropdown buttons */}
        <div className="hidden flex-wrap items-center gap-1.5 md:flex">
          {groups.map((group) => {
            const isOpen = openGroupId === group.id;
            const hasActive = (group.activeCount ?? 0) > 0;
            return (
              <div key={group.id} className="relative">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenGroupId(isOpen ? null : group.id)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-sm border px-3 text-xs font-bold transition-colors duration-150 ${
                    isOpen || hasActive
                      ? "border-blue bg-blue-soft text-fg"
                      : "border-line-strong bg-panel text-fg hover:border-blue"
                  }`}
                >
                  <span>{group.label}</span>
                  {hasActive ? (
                    <span className="price-num text-[11px] font-extrabold text-blue-text">({group.activeCount})</span>
                  ) : null}
                  <ChevronDownIcon size={14} />
                </button>
                {isOpen ? (
                  <div className="pop-down absolute start-0 top-full z-30 mt-1.5 w-64 rounded-sm border border-line-strong bg-panel p-3 text-fg">
                    {group.content}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Active filter pills inline in the same bar */}
        {activePills.map((pill) => (
          <span
            key={pill.id}
            className="inline-flex h-8 items-center gap-1 rounded-sm border border-blue/50 bg-blue-soft ps-2.5 pe-1 text-xs font-bold text-fg"
          >
            <span className="max-w-[160px] truncate">{pill.label}</span>
            <button
              type="button"
              aria-label={`${tc("close")}: ${pill.label}`}
              onClick={pill.onRemove}
              className="inline-flex size-6 items-center justify-center rounded-sm text-muted transition-colors duration-150 hover:bg-panel hover:text-fg"
            >
              <CloseIcon size={13} />
            </button>
          </span>
        ))}

        {activePills.length > 1 && onClearAll ? (
          <button
            type="button"
            onClick={onClearAll}
            className="px-1.5 text-xs font-bold text-muted underline-offset-4 transition-colors duration-150 hover:text-fg hover:underline"
          >
            {t("clearAll")}
          </button>
        ) : null}

        {/* End of bar: result count + sort */}
        <div className="ms-auto flex items-center gap-2.5">
          <span className="price-num text-xs font-bold text-muted">{resultCountText}</span>
          {sortOptions && sortOptions.length > 0 && onSortChange ? (
            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-muted">
              {sortLabel ? <span className="sr-only">{sortLabel}</span> : null}
              <select
                value={sortValue}
                onChange={(event) => onSortChange(event.target.value)}
                className="h-9 rounded-sm border border-line-strong bg-panel px-2.5 text-xs font-bold text-fg focus:border-blue focus:outline-none"
              >
                {sortOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      </div>

      {/* Phone full-screen filter page (`brief.md §4`) */}
      <dialog
        ref={dialogRef}
        aria-label={t("title")}
        onClose={() => setMobileFullOpen(false)}
        className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-canvas p-0 text-fg md:hidden"
      >
        {mobileFullOpen ? (
          <div className="flex h-full flex-col">
            <div className="flex shrink-0 items-center justify-between border-b border-line bg-panel px-4 py-3">
              <b className="type-section-title">{t("title")}</b>
              <div className="flex items-center gap-2">
                {activePills.length > 0 && onClearAll ? (
                  <button
                    type="button"
                    onClick={onClearAll}
                    className="px-2 text-xs font-bold text-muted hover:text-fg"
                  >
                    {t("clearAll")}
                  </button>
                ) : null}
                <IconButton icon={CloseIcon} label={tc("close")} variant="secondary" size="sm" onClick={() => setMobileFullOpen(false)} />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="flex flex-col gap-5">
                {groups.map((group) => (
                  <section key={group.id} className="flex flex-col gap-2 border-b border-line pb-4 last:border-b-0">
                    <h3 className="m-0 text-xs font-extrabold text-muted">{group.label}</h3>
                    {group.content}
                  </section>
                ))}
              </div>
            </div>
            <div className="shrink-0 border-t border-line bg-panel p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <Button variant="primary" className="w-full" onClick={() => setMobileFullOpen(false)}>
                {applyLabel ?? `${t("title")} (${resultCountText})`}
              </Button>
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
