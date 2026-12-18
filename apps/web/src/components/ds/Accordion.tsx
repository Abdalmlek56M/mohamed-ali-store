"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cx, ICON_STROKE } from "./variants";

export interface AccordionItem {
  id: string;
  title: string;
  icon?: LucideIcon;
  content: ReactNode;
  defaultOpen?: boolean;
}

interface AccordionProps {
  items: AccordionItem[];
  /** Same name on every item makes them exclusive (one open at a time). */
  name?: string;
  className?: string;
}

/** Smooth animated accordion with silky CSS grid-row expansion (filters, FAQ, specs). */
export function Accordion({ items, name, className }: AccordionProps) {
  const [openIds, setOpenIds] = useState<string[]>(() => items.filter((item) => item.defaultOpen).map((item) => item.id));

  function toggle(id: string) {
    setOpenIds((current) => {
      const isOpen = current.includes(id);
      if (name) return isOpen ? [] : [id];
      return isOpen ? current.filter((item) => item !== id) : [...current, id];
    });
  }

  return (
    <div className={cx("divide-y divide-border/70 border-y border-border/70", className)}>
      {items.map((item) => {
        const isOpen = openIds.includes(item.id);
        return (
          <div key={item.id} className={cx("transition-colors duration-200 ease-standard", isOpen && "bg-surface-2/35")}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => toggle(item.id)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 px-2.5 py-3.5 text-start text-h4 font-semibold text-text transition-colors duration-200 ease-standard hover:text-link focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                {item.icon ? (
                  <span
                    aria-hidden="true"
                    className={cx(
                      "inline-flex size-8 shrink-0 items-center justify-center rounded-xl transition-colors duration-200",
                      isOpen ? "bg-primary text-on-primary shadow-xs" : "bg-primary-soft text-link"
                    )}
                  >
                    <item.icon className="size-4" strokeWidth={ICON_STROKE} />
                  </span>
                ) : null}
                <span className="min-w-0 text-start text-wrap [overflow-wrap:anywhere]">{item.title}</span>
              </span>
              <ChevronDown
                className={cx(
                  "size-5 shrink-0 text-text-3 transition-transform duration-300 ease-standard",
                  isOpen && "rotate-180 text-link"
                )}
                strokeWidth={ICON_STROKE}
                aria-hidden="true"
              />
            </button>
            <div
              className={cx(
                "grid transition-[grid-template-rows,opacity] duration-300 ease-standard motion-reduce:transition-none",
                isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
              )}
              aria-hidden={!isOpen}
            >
              <div className="overflow-hidden">
                <div className="px-2.5 pb-4 pt-1 text-body leading-relaxed text-text-2">{item.content}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
