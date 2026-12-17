"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ds/Button";
import { pagerView, type PageInfo } from "./paging";

const PAGE_BTN =
  "inline-flex min-h-[44px] min-w-[44px] md:min-h-0 md:h-9 md:min-w-9 items-center justify-center rounded-xl px-2.5 font-price text-small font-semibold tabular-nums transition-all duration-200 ease-standard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** "21–40 of 135" and the page buttons under a table; hidden when everything fits on one page. */
export function Pager({ info, onPage }: { info: PageInfo; onPage: (page: number) => void }) {
  const t = useTranslations("admin.kit.pager");
  const view = pagerView(info);
  const current = Math.min(Math.max(1, info.page), view.pages);

  return (
    <nav aria-label={t("label")} className="flex flex-wrap items-center justify-between gap-3 text-small">
      <span className="font-price text-text-2 tabular-nums">{t("range", { from: view.from, to: view.to, total: info.total })}</span>
      {view.pages > 1 ? (
        <div className="flex flex-wrap items-center gap-1">
          <Button variant="outline" size="sm" iconStart={ChevronLeft} disabled={!view.hasPrevious} onClick={() => onPage(current - 1)}>
            {t("previous")}
          </Button>
          {view.numbers.map((number, index) =>
            number === null ? (
              <span key={`gap-${index}`} aria-hidden="true" className="px-1 text-text-3">
                …
              </span>
            ) : (
              <button
                key={number}
                type="button"
                aria-current={number === current ? "page" : undefined}
                onClick={() => onPage(number)}
                className={`${PAGE_BTN} ${number === current ? "bg-primary text-on-primary" : "text-text-2 hover:bg-surface-3 hover:text-text"}`}
              >
                {number}
              </button>
            )
          )}
          <Button variant="outline" size="sm" iconEnd={ChevronRight} flipIconEnd disabled={!view.hasNext} onClick={() => onPage(current + 1)}>
            {t("next")}
          </Button>
        </div>
      ) : null}
    </nav>
  );
}
