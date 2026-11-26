"use client";

import { ChevronDown, ChevronUp, ChevronsUpDown, Ellipsis } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Checkbox } from "./Checkbox";
import { DropdownMenu, type MenuItem } from "./DropdownMenu";
import { IconButton } from "./IconButton";
import { Skeleton } from "./Skeleton";
import { cx, ICON_STROKE } from "./variants";

export interface DataColumn<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  align?: "start" | "end";
  className?: string;
}

export interface SortState {
  columnId: string;
  direction: "asc" | "desc";
}

interface DataTableProps<T> {
  /** Accessible name of the table. */
  label: string;
  columns: DataColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  /** Turns on the selection column. */
  selectedIds?: string[];
  onSelectionChange?: (ids: string[]) => void;
  rowActions?: (row: T) => MenuItem[];
  loading?: boolean;
  loadingRows?: number;
  /** Shown in one row when there are no rows (an EmptyState). */
  empty?: ReactNode;
  /** Pagination slot under the table. */
  footer?: ReactNode;
  /** Height limit that makes the body scroll under the sticky head, e.g. "max-h-96". */
  heightClassName?: string;
  className?: string;
}

const CELL = "border-b border-border px-3 py-2.5";

export function DataTable<T>({
  label,
  columns,
  rows,
  getRowId,
  sort,
  onSortChange,
  selectedIds,
  onSelectionChange,
  rowActions,
  loading = false,
  loadingRows = 5,
  empty,
  footer,
  heightClassName,
  className
}: DataTableProps<T>) {
  const t = useTranslations("ds");
  const selectable = selectedIds !== undefined && onSelectionChange !== undefined;
  const ids = rows.map(getRowId);
  const allSelected = selectable && ids.length > 0 && ids.every((id) => selectedIds.includes(id));
  const span = columns.length + (selectable ? 1 : 0) + (rowActions ? 1 : 0);

  function toggleRow(id: string) {
    if (!selectable) return;
    onSelectionChange(selectedIds.includes(id) ? selectedIds.filter((selected) => selected !== id) : [...selectedIds, id]);
  }

  function toggleSort(columnId: string) {
    onSortChange?.({ columnId, direction: sort?.columnId === columnId && sort.direction === "asc" ? "desc" : "asc" });
  }

  const head = "sticky top-0 z-10 bg-surface-2 text-caption font-semibold uppercase text-text-2";

  return (
    <div className={cx("overflow-hidden rounded-md border border-border bg-surface", className)}>
      <div className={cx("overflow-auto", heightClassName)}>
        <table className="w-full border-collapse text-small text-text">
          <caption className="sr-only">{label}</caption>
          <thead>
            <tr>
              {selectable ? (
                <th scope="col" className={cx(head, CELL, "w-10")}>
                  <Checkbox label={t("selectAll")} hideLabel checked={allSelected} onChange={() => onSelectionChange(allSelected ? [] : ids)} />
                </th>
              ) : null}
              {columns.map((column) => {
                const sorted = sort?.columnId === column.id ? sort.direction : null;
                const SortIcon = sorted === "asc" ? ChevronUp : sorted === "desc" ? ChevronDown : ChevronsUpDown;
                return (
                  <th
                    key={column.id}
                    scope="col"
                    aria-sort={column.sortable ? (sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none") : undefined}
                    className={cx(head, CELL, column.align === "end" ? "text-end" : "text-start", column.className)}
                  >
                    {column.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(column.id)}
                        aria-label={t("sortBy", { column: column.header })}
                        className="-mx-1 inline-flex items-center gap-1 rounded-xs px-1 uppercase transition-colors duration-120 ease-standard hover:text-text"
                      >
                        {column.header}
                        <SortIcon className={cx("size-4", sorted ? "text-link" : "text-text-3")} strokeWidth={ICON_STROKE} aria-hidden="true" />
                      </button>
                    ) : (
                      column.header
                    )}
                  </th>
                );
              })}
              {rowActions ? (
                <th scope="col" className={cx(head, CELL, "w-12")}>
                  <span className="sr-only">{t("rowActions")}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: loadingRows }, (_, index) => (
                <tr key={index} aria-hidden="true">
                  <td colSpan={span} className={CELL}>
                    <Skeleton className="h-5 w-full" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={span} className="px-3 py-2">
                  {empty}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const id = getRowId(row);
                const selected = selectable && selectedIds.includes(id);
                return (
                  <tr key={id} aria-selected={selectable ? selected : undefined} className={cx("transition-colors duration-120 ease-standard", selected ? "bg-primary-soft" : "hover:bg-surface-2")}>
                    {selectable ? (
                      <td className={CELL}>
                        <Checkbox label={t("selectRow")} hideLabel checked={selected} onChange={() => toggleRow(id)} />
                      </td>
                    ) : null}
                    {columns.map((column) => (
                      <td key={column.id} className={cx(CELL, column.align === "end" ? "text-end" : "text-start", column.className)}>
                        {column.cell(row)}
                      </td>
                    ))}
                    {rowActions ? (
                      <td className={cx(CELL, "text-end")}>
                        <DropdownMenu
                          align="end"
                          items={rowActions(row)}
                          trigger={(props) => <IconButton {...props} icon={Ellipsis} size="sm" label={t("rowActions")} />}
                        />
                      </td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {footer ? <div className="border-t border-border bg-surface px-3 py-3">{footer}</div> : null}
    </div>
  );
}
