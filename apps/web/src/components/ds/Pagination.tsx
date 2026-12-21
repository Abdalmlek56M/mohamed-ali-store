import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { ActionElement } from "./ActionElement";
import { pageItems, pageRange } from "./pagination-rules";
import { cx, ICON_STROKE } from "./variants";

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  /** Renders links (server-friendly) when given; otherwise buttons that call `onPageChange`. */
  hrefFor?: (page: number) => string;
  onPageChange?: (page: number) => void;
  className?: string;
}

const CELL =
  "inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-sm px-2 text-small font-medium tabular-nums transition-colors duration-120 ease-standard";

/** "Showing 1–24 of 310" plus previous, numbers with gaps, next. */
export function Pagination({ page, pageSize, total, hrefFor, onPageChange, className }: PaginationProps) {
  const t = useTranslations("ds");
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const { from, to } = pageRange(page, pageSize, total);

  function cell(target: number, children: ReactNode, extra: string, disabled = false, label?: string) {
    return (
      <ActionElement
        href={hrefFor && !disabled ? hrefFor(target) : undefined}
        rel={hrefFor && !disabled && label ? (target > page ? "next" : "prev") : undefined}
        disabled={disabled}
        aria-label={label}
        aria-current={target === page && !label ? "page" : undefined}
        onClick={onPageChange && !disabled ? () => onPageChange(target) : undefined}
        className={cx(CELL, extra, disabled && "pointer-events-none text-text-3")}
      >
        {children}
      </ActionElement>
    );
  }

  const idle = "text-text hover:bg-surface-3";

  return (
    <nav aria-label={t("pagination")} className={cx("flex flex-wrap items-center justify-between gap-3", className)}>
      <p className="text-small text-text-2 tabular-nums">{t("showing", { from, to, total })}</p>
      <ul className="flex items-center gap-1">
        <li>
          {cell(
            page - 1,
            <>
              <ChevronLeft className="size-4 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span className="hidden sm:inline">{t("previous")}</span>
            </>,
            idle,
            page <= 1,
            t("previous")
          )}
        </li>
        {pageItems(page, pageCount).map((item, index) =>
          item === "gap" ? (
            <li key={`gap-${index}`} aria-hidden="true" className="inline-flex h-8 min-w-8 items-center justify-center text-text-3">
              …
            </li>
          ) : (
            <li key={item}>{cell(item, item, item === page ? "bg-primary text-on-primary" : idle)}</li>
          )
        )}
        <li>
          {cell(
            page + 1,
            <>
              <span className="hidden sm:inline">{t("next")}</span>
              <ChevronRight className="size-4 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
            </>,
            idle,
            page >= pageCount,
            t("next")
          )}
        </li>
      </ul>
    </nav>
  );
}
