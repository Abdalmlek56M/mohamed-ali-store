"use client";

import { ArrowDown, ArrowUp, Check, ChevronRight, Inbox, LayoutGrid, RefreshCw, SlidersHorizontal, Table2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { Skeleton } from "@/components/ds/Skeleton";
import { ICON_STROKE } from "@/components/ds/variants";
import type { Load } from "@/lib/hooks/use-load";
import {
  isToggleableColumn,
  parseTablePrefs,
  tablePrefsKey,
  toggleHiddenColumn,
  visibleColumns,
  type TablePrefs,
  type TableViewMode
} from "./table-prefs";
import { ariaSort, nextSort, type SortState } from "./table-sort";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** The API sort field; the header becomes a sort button. */
  sortKey?: string;
  /** Numbers and money line up at the end. */
  align?: "start" | "end";
  /** A fixed share of the table width (e.g. "32%"), so header and body stay in the same column. */
  width?: string;
  /** On a phone this value takes the whole card width (long names). */
  phoneFull?: boolean;
  /** Mobile card layout independent of desktop column order and saved column keys. */
  phoneSlot?: "title" | "actions";
  phoneOmit?: (row: T) => boolean;
  /** An action already available through the card's leading button. */
  phoneDuplicateOf?: string;
  /** The row's buttons: they stay in view at the end edge when a wide table scrolls sideways. */
  pinned?: boolean;
}

/** The last column of a list: the row's buttons, under the same title everywhere. */
export function actionsColumn<T>(cell: (row: T) => ReactNode): Column<T> {
  return { key: "actions", header: "", cell, pinned: true, phoneFull: true };
}

interface DataTableProps<T> {
  /** Screen-reader name of the table (also used to remember column & view preferences per user). */
  label: string;
  columns: readonly Column<T>[];
  state: Load<readonly T[]>;
  onRetry: () => void;
  rowKey: (row: T) => string;
  empty: string;
  sort?: SortState | null;
  onSort?: (sort: SortState | null) => void;
  /** Clicking anywhere on a row (not on its own buttons or links) opens it. */
  onRowClick?: (row: T) => void;
}

const SKELETON_ROWS = 5;

/** The sort arrow of a header: brand blue for the active column, subtle hint on hover/focus for others. */
function SortMark({ direction }: { direction: SortState["direction"] | null }) {
  const Arrow = direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <span aria-hidden="true" className={`flex ${direction ? "text-link" : "opacity-35 group-hover:opacity-100 group-focus-visible:opacity-100"}`}>
      <Arrow className="size-3.5" strokeWidth={ICON_STROKE} />
    </span>
  );
}

const PINNED_HEAD = " md:sticky md:end-0 md:bg-surface-2";
const PINNED_CELL = " md:sticky md:end-0 md:bg-surface md:border-t md:border-border/70";

const FULL_WIDTH_KEYS = new Set(["email", "content", "items", "period", "description", "note", "notes", "address", "reason", "details", "changes"]);
const STATUS_KEYS = new Set(["status", "state"]);

function isWideMobileColumn<T>(col: Column<T>): boolean {
  return Boolean(col.phoneFull || FULL_WIDTH_KEYS.has(col.key));
}

const EMPTY_PREFS_RAW = "";
const prefsListeners = new Set<() => void>();
function subscribeTablePrefs(onStoreChange: () => void) {
  prefsListeners.add(onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    prefsListeners.delete(onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}
function notifyTablePrefs() {
  prefsListeners.forEach((listener) => listener());
}

/** The admin list table: sortable headers, per-user column visibility picker, table/cards switcher, loading & empty states. */
export function DataTable<T>({ label, columns, state, onRetry, rowKey, empty, sort = null, onSort, onRowClick }: DataTableProps<T>) {
  const t = useTranslations("admin.kit");
  const toggleable = useMemo(() => columns.filter(isToggleableColumn), [columns]);
  const toggleableKeys = useMemo(() => toggleable.map((c) => c.key), [toggleable]);
  const showTools = toggleable.length >= 4;
  const storageKey = tablePrefsKey(label);

  const rawPrefs = useSyncExternalStore(
    subscribeTablePrefs,
    () => {
      if (!showTools) return EMPTY_PREFS_RAW;
      try {
        return window.localStorage.getItem(storageKey) ?? EMPTY_PREFS_RAW;
      } catch {
        return EMPTY_PREFS_RAW;
      }
    },
    () => EMPTY_PREFS_RAW
  );
  const prefs = useMemo(() => parseTablePrefs(rawPrefs || null), [rawPrefs]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && event.target instanceof Node && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  function updatePrefs(next: TablePrefs) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      notifyTablePrefs();
    } catch {
      // ignore storage errors
    }
  }

  function handleToggleColumn(key: string) {
    updatePrefs({ ...prefs, hidden: toggleHiddenColumn(prefs.hidden, key, toggleableKeys) });
  }

  function handleView(view: TableViewMode) {
    updatePrefs({ ...prefs, view });
  }

  const activeColumns = useMemo(() => (showTools ? visibleColumns(columns, prefs.hidden) : [...columns]), [columns, prefs.hidden, showTools]);
  const hiddenCount = toggleableKeys.filter((k) => prefs.hidden.includes(k)).length;
  const cellAlign = (column: Column<T>) => (column.align === "end" ? "text-end" : "text-start");
  const fixed = activeColumns.some((column) => column.width);
  const header = (column: Column<T>) => column.header || (column.pinned ? t("rows.actions") : "");
  const isInteractiveClick = (target: EventTarget) =>
    Boolean((target as HTMLElement).closest("a,button,input,select,textarea,label,summary,[role=button]"));

  const toolbar = showTools ? (
    <div className="mb-2 flex items-center justify-end gap-2">
      <div ref={menuRef} className="relative">
        <button
          type="button"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((current) => !current)}
          className={`inline-flex h-11 items-center gap-1.5 md:h-8 rounded-xl border px-3 text-caption font-semibold transition-all duration-200 ease-standard ${
            hiddenCount > 0 || menuOpen
              ? "border-primary bg-primary-soft text-link"
              : "border-border/80 bg-surface text-text-2 hover:bg-surface-2 hover:text-text"
          }`}
        >
          <SlidersHorizontal className="size-3.5" strokeWidth={ICON_STROKE} aria-hidden="true" />
          <span>{t("table.columns")}</span>
          {hiddenCount > 0 ? (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-xs bg-primary px-1 font-price text-[11px] font-bold text-on-primary">
              {toggleable.length - hiddenCount}/{toggleable.length}
            </span>
          ) : null}
        </button>

        {menuOpen ? (
          <div className="absolute end-0 top-full z-40 mt-1.5 w-56 rounded-2xl bg-surface p-2.5 shadow-lg ring-1 ring-border/70">
            <div className="mb-1.5 flex items-center justify-between border-b border-border px-1.5 pb-1.5">
              <span className="text-caption font-semibold text-text-3">{t("table.columns")}</span>
              {hiddenCount > 0 ? (
                <button
                  type="button"
                  onClick={() => updatePrefs({ ...prefs, hidden: [] })}
                  className="text-caption font-semibold text-link hover:underline"
                >
                  {t("table.reset")}
                </button>
              ) : null}
            </div>
            <ul className="m-0 flex max-h-64 list-none flex-col gap-0.5 overflow-y-auto p-0">
              {toggleable.map((column) => {
                const checked = !prefs.hidden.includes(column.key);
                const lastVisible = checked && toggleable.length - hiddenCount <= 1;
                return (
                  <li key={column.key}>
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={checked}
                      disabled={lastVisible}
                      onClick={() => handleToggleColumn(column.key)}
                      className="flex min-h-11 w-full items-center gap-2 rounded-xs px-2 py-1.5 md:min-h-0 text-start text-small text-text transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:text-text-3"
                    >
                      <span
                        aria-hidden="true"
                        className={`inline-flex size-4 shrink-0 items-center justify-center rounded-xs border ${
                          checked ? "border-primary bg-primary text-on-primary" : "border-border-strong bg-surface"
                        }`}
                      >
                        {checked ? <Check className="size-3" strokeWidth={2.5} /> : null}
                      </span>
                      <span className="truncate">{column.header}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>

      <div role="group" aria-label={t("table.viewTable")} className="hidden rounded-xl border border-border/80 bg-surface p-0.5 shadow-2xs @min-[44rem]/list:inline-flex">
        <button
          type="button"
          aria-pressed={prefs.view === "table"}
          title={t("table.viewTable")}
          aria-label={t("table.viewTable")}
          onClick={() => handleView("table")}
          className={`inline-flex h-7 w-8 items-center justify-center rounded-lg transition-all duration-200 ease-standard ${
            prefs.view === "table" ? "bg-primary text-on-primary" : "text-text-3 hover:bg-surface-2 hover:text-text"
          }`}
        >
          <Table2 className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-pressed={prefs.view === "cards"}
          title={t("table.viewCards")}
          aria-label={t("table.viewCards")}
          onClick={() => handleView("cards")}
          className={`inline-flex h-7 w-8 items-center justify-center rounded-lg transition-all duration-200 ease-standard ${
            prefs.view === "cards" ? "bg-primary text-on-primary" : "text-text-3 hover:bg-surface-2 hover:text-text"
          }`}
        >
          <LayoutGrid className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
      </div>
    </div>
  ) : null;

  const selectCol = activeColumns.find((col) => col.key === "select");
  const pinnedCols = activeColumns.filter((col) => col.pinned || col.phoneSlot === "actions");
  const fields = activeColumns.filter((col) => col !== selectCol && !pinnedCols.includes(col));
  const primaryCol = fields.find((col) => col.phoneSlot === "title") ?? fields.find((col) => !STATUS_KEYS.has(col.key)) ?? fields[0];
  const statusCol = fields.find((col) => col !== primaryCol && STATUS_KEYS.has(col.key));
  const restCols = fields.filter((col) => col !== primaryCol && col !== statusCol);

  const cardsView = (gridClass: string) => {
    if (state.status === "loading") {
      return (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="rounded-2xl bg-surface p-4 shadow-xs ring-1 ring-border/60">
              <Skeleton className="mb-3 h-5 w-2/3" />
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
              </div>
            </div>
          ))}
        </div>
      );
    }
    if (state.status === "error") {
      return (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl bg-surface px-4 py-8 text-center shadow-xs ring-1 ring-border/60">
          <p className="text-body font-semibold text-text">{t("loadFailed")}</p>
          <Button variant="outline" size="sm" iconStart={RefreshCw} onClick={onRetry}>
            {t("retry")}
          </Button>
        </div>
      );
    }
    if (state.data.length === 0) {
      return (
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-surface px-4 py-10 text-center text-text-2 shadow-xs ring-1 ring-border/60">
          <span aria-hidden="true" className="inline-flex size-12 items-center justify-center rounded-full bg-surface-3">
            <Inbox className="size-6" strokeWidth={ICON_STROKE} />
          </span>
          <p className="text-body font-medium">{empty}</p>
        </div>
      );
    }
    return (
      <ul aria-label={label} className={`m-0 grid list-none gap-3 p-0 ${gridClass}`}>
        {state.data.map((row) => (
          <li
            key={rowKey(row)}
            onClick={onRowClick ? (event) => { if (!isInteractiveClick(event.target)) onRowClick(row); } : undefined}
            className={`${
              onRowClick
                ? "cursor-pointer hover:shadow-md hover:ring-primary/40 active:scale-[0.995] "
                : ""
            }flex flex-col overflow-hidden rounded-2xl bg-surface shadow-xs ring-1 ring-border/70 transition-[box-shadow,transform,border-color] duration-200 ease-standard`}
          >
            {primaryCol || selectCol ? (
              <div className="flex items-start justify-between gap-3 border-b border-border/70 bg-surface-2/65 px-4 py-3">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  {selectCol ? <div className="shrink-0 pt-0.5">{selectCol.cell(row)}</div> : null}
                  <div className="min-w-0 flex-1 break-words text-body font-bold text-text [overflow-wrap:anywhere] [&>*]:max-w-full">
                    {primaryCol?.cell(row)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {statusCol ? <div className="shrink-0">{statusCol.cell(row)}</div> : null}
                  {onRowClick ? (
                    <ChevronRight className="size-4 shrink-0 text-text-3 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  ) : null}
                </div>
              </div>
            ) : null}

            {restCols.length > 0 ? (
              <dl className="m-0 grid flex-1 grid-cols-2 gap-x-4 gap-y-3 p-4 empty:hidden">
                {restCols.map((column) => {
                  if (column.phoneOmit?.(row)) return null;
                  const value = column.cell(row);
                  if (value == null || value === "" || typeof value === "boolean") return null;
                  const label = header(column);
                  return (
                    <div
                      key={column.key}
                      className={`flex min-w-0 flex-col items-start gap-1${isWideMobileColumn(column) ? " col-span-2" : ""}`}
                    >
                      {label ? <dt className="text-caption font-semibold text-text-2">{label}</dt> : null}
                      <dd className="m-0 w-full min-w-0 break-words text-small font-medium text-text [overflow-wrap:anywhere] [&>*]:max-w-full">
                        {value}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            ) : null}

            {pinnedCols.length > 0 ? (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/70 bg-surface-2/45 px-4 py-2.5 empty:hidden">
                {pinnedCols.map((column) => {
                  if (column.phoneDuplicateOf && column.phoneDuplicateOf === primaryCol?.key) return null;
                  const value = column.cell(row);
                  return value == null ? null : <div key={column.key} className="flex min-w-0 flex-wrap items-center gap-2">{value}</div>;
                })}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    );
  };

  // Desktop cards view mode (when user selects Cards view from the toolbar)
  if (showTools && prefs.view === "cards") {
    return (
      <div className="@container/list min-w-0">
        {toolbar}
        {cardsView("grid-cols-1 @min-[44rem]/list:grid-cols-2 @min-[68rem]/list:grid-cols-3")}
      </div>
    );
  }

  let body: ReactNode;
  if (state.status === "loading") {
    body = Array.from({ length: SKELETON_ROWS }, (_, index) => (
      <tr key={index} aria-hidden="true">
        <td colSpan={activeColumns.length} className="px-3 py-3">
          <Skeleton className="h-5 w-full" />
        </td>
      </tr>
    ));
  } else if (state.status === "error") {
    body = (
      <tr>
        <td colSpan={activeColumns.length} className="px-3 py-8">
          <div role="alert" className="flex flex-col items-center gap-3 text-center">
            <p className="text-body font-semibold text-text">{t("loadFailed")}</p>
            <Button variant="outline" size="sm" iconStart={RefreshCw} onClick={onRetry}>
              {t("retry")}
            </Button>
          </div>
        </td>
      </tr>
    );
  } else if (state.data.length === 0) {
    body = (
      <tr>
        <td colSpan={activeColumns.length} className="px-3 py-10 text-center">
          <div className="flex flex-col items-center gap-2 text-text-2">
            <span aria-hidden="true" className="inline-flex size-12 items-center justify-center rounded-full bg-surface-3">
              <Inbox className="size-6" strokeWidth={ICON_STROKE} />
            </span>
            <p className="text-body font-medium">{empty}</p>
          </div>
        </td>
      </tr>
    );
  } else {
    body = state.data.map((row) => (
      <tr
        key={rowKey(row)}
        onClick={onRowClick ? (event) => { if (!isInteractiveClick(event.target)) onRowClick(row); } : undefined}
        className={`${onRowClick ? "cursor-pointer " : ""}border-t border-border/70 transition-colors duration-200 ease-standard hover:bg-surface-2/80`}
      >
        {activeColumns.map((column) => (
          <td
            key={column.key}
            className={`px-4 py-[var(--row-py,0.625rem)] align-middle text-body text-text ${cellAlign(column)}${column.pinned ? PINNED_CELL : ""}`}
          >
            {column.cell(row)}
          </td>
        ))}
      </tr>
    ));
  }

  return (
    <div className="@container/list min-w-0">
      {toolbar}
      {/* A split editor can leave a narrow list even on a large screen. */}
      <div className="@min-[44rem]/list:hidden">{cardsView("grid-cols-1")}</div>
      <div className="hidden overflow-x-auto rounded-2xl bg-surface shadow-xs ring-1 ring-border/60 @min-[44rem]/list:block">
        <table aria-label={label} aria-busy={state.status === "loading"} className={`data-table w-full border-collapse text-small ${fixed ? "table-fixed" : ""}`}>
          {fixed ? (
            <colgroup>
              {activeColumns.map((column) => (
                <col key={column.key} style={column.width ? { width: column.width } : undefined} />
              ))}
            </colgroup>
          ) : null}
          <thead className="border-b border-border bg-surface-2 text-caption text-text-3">
            <tr>
              {activeColumns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={column.sortKey ? ariaSort(sort, column.sortKey) : undefined}
                  className={`whitespace-nowrap px-4 py-[var(--row-py,0.625rem)] font-semibold ${cellAlign(column)}${column.pinned ? PINNED_HEAD : ""}`}
                >
                  {column.sortKey && onSort ? (
                    <button type="button" onClick={() => onSort(nextSort(sort, column.sortKey as string))} className="group inline-flex min-h-8 items-center gap-1 font-semibold text-text-2 hover:text-text">
                      {header(column)}
                      <SortMark direction={sort?.key === column.sortKey ? sort.direction : null} />
                    </button>
                  ) : (
                    header(column)
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{body}</tbody>
        </table>
      </div>
    </div>
  );
}
