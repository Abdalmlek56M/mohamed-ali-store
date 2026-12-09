"use client";

import { ArrowDown, ArrowUp, Inbox, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { Skeleton } from "@/components/ds/Skeleton";
import { ICON_STROKE } from "@/components/ds/variants";
import type { Load } from "@/lib/hooks/use-load";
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
  /** The row's buttons: they stay in view at the end edge when a wide table scrolls sideways. */
  pinned?: boolean;
}

/** The last column of a list: the row's buttons, under the same title everywhere. */
export function actionsColumn<T>(cell: (row: T) => ReactNode): Column<T> {
  return { key: "actions", header: "", cell, pinned: true, phoneFull: true };
}

interface DataTableProps<T> {
  /** Screen-reader name of the table. */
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
const PINNED_CELL = " md:sticky md:end-0 md:bg-surface md:border-t md:border-border";

// On a phone each row becomes a card: the column names sit above the values (`data-label`), the header row is hidden and empty cells vanish.
const PHONE_ROW = "max-md:mb-2 max-md:grid max-md:grid-cols-2 max-md:gap-x-3 max-md:gap-y-2.5 max-md:rounded-md max-md:border max-md:border-border max-md:bg-surface max-md:p-3";
const PHONE_CELL = "max-md:flex max-md:min-w-0 max-md:flex-col max-md:items-start max-md:gap-0.5 max-md:p-0 max-md:text-start max-md:empty:hidden max-md:before:text-caption max-md:before:text-text-3 max-md:before:content-[attr(data-label)]";

/** The admin list table: sortable headers, loading rows, retry on failure and empty message; collapses to cards on phones. */
export function DataTable<T>({ label, columns, state, onRetry, rowKey, empty, sort = null, onSort, onRowClick }: DataTableProps<T>) {
  const t = useTranslations("admin.kit");
  const cellAlign = (column: Column<T>) => (column.align === "end" ? "text-end" : "text-start");
  const fixed = columns.some((column) => column.width);
  const header = (column: Column<T>) => column.header || (column.pinned ? t("rows.actions") : "");

  let body: ReactNode;
  if (state.status === "loading") {
    body = Array.from({ length: SKELETON_ROWS }, (_, index) => (
      <tr key={index} aria-hidden="true">
        <td colSpan={columns.length} className="px-3 py-3">
          <Skeleton className="h-5 w-full" />
        </td>
      </tr>
    ));
  } else if (state.status === "error") {
    body = (
      <tr>
        <td colSpan={columns.length} className="px-3 py-8">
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
        <td colSpan={columns.length} className="px-3 py-10 text-center">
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
        onClick={onRowClick ? (event) => { if (!(event.target as HTMLElement).closest("a,button,input,select,textarea,label,summary,[role=button]")) onRowClick(row); } : undefined}
        className={`${onRowClick ? "cursor-pointer " : ""}border-t border-border transition-colors duration-120 ease-standard hover:bg-surface-2 max-md:border-t max-md:hover:bg-surface ${PHONE_ROW}`}>
        {columns.map((column) => (
          <td
            key={column.key}
            data-label={header(column)}
            className={`px-4 py-[var(--row-py,0.625rem)] align-middle text-body text-text ${cellAlign(column)} ${PHONE_CELL}${column.phoneFull ? " max-md:col-span-2" : ""}${column.pinned ? PINNED_CELL : ""}`}
          >
            {column.cell(row)}
          </td>
        ))}
      </tr>
    ));
  }

  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface shadow-xs max-md:overflow-visible max-md:border-0 max-md:bg-transparent max-md:shadow-none">
      <table aria-label={label} aria-busy={state.status === "loading"} className={`data-table w-full border-collapse text-small max-md:block ${fixed ? "table-fixed" : ""}`}>
        {fixed ? (
          <colgroup>
            {columns.map((column) => (
              <col key={column.key} style={column.width ? { width: column.width } : undefined} />
            ))}
          </colgroup>
        ) : null}
        <thead className="border-b border-border bg-surface-2 text-caption text-text-3 max-md:hidden">
          <tr>
            {columns.map((column) => (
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
        <tbody className="max-md:block">{body}</tbody>
      </table>
    </div>
  );
}
