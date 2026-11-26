"use client";

import { IconButton } from "@/components/ui/Button";
import { ArrowBackIcon, ArrowEndIcon } from "@/components/ui/icons";
import { pageWindow } from "./page-window-rules";

export interface PageNumbersProps {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  label: string;
  previousLabel: string;
  nextLabel: string;
  /** Accessible name of one page button ("صفحة 3"). */
  pageLabel: (page: number) => string;
  className?: string;
}

/** Numbered pagination (`brief.md §4`): square 40 px buttons, the current page filled blue, previous and next arrows at the ends. */
export function PageNumbers({ page, pageCount, onChange, label, previousLabel, nextLabel, pageLabel, className = "" }: PageNumbersProps) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label={label} className={`flex flex-wrap items-center justify-center gap-1.5 ${className}`}>
      <IconButton icon={ArrowBackIcon} label={previousLabel} variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)} />
      {pageWindow(page, pageCount).map((slot, index) =>
        slot === "gap" ? (
          <span key={`gap-${index}`} aria-hidden="true" className="flex size-10 items-center justify-center text-muted">
            …
          </span>
        ) : (
          <button
            key={slot}
            type="button"
            aria-label={pageLabel(slot)}
            aria-current={slot === page ? "page" : undefined}
            onClick={() => onChange(slot)}
            className={`price-num flex size-10 items-center justify-center rounded-sm border-2 text-sm font-extrabold transition-colors duration-150 ${
              slot === page ? "border-blue bg-blue text-on-blue" : "border-line-strong bg-panel text-fg hover:border-blue"
            }`}
          >
            {slot}
          </button>
        )
      )}
      <IconButton icon={ArrowEndIcon} label={nextLabel} variant="secondary" disabled={page >= pageCount} onClick={() => onChange(page + 1)} />
    </nav>
  );
}
