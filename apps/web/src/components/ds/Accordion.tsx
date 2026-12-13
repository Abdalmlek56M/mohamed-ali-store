import { ChevronDown, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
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

/** Native details/summary: works without JavaScript (filters, FAQ, specs on phone). */
export function Accordion({ items, name, className }: AccordionProps) {
  return (
    <div className={cx("divide-y divide-border border-y border-border", className)}>
      {items.map((item) => (
        <details key={item.id} name={name} open={item.defaultOpen} className="group transition-colors duration-150 open:bg-surface-2/40">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-2 py-3.5 text-h4 text-text transition-colors duration-150 ease-standard hover:text-link">
            <span className="flex min-w-0 items-center gap-2.5">
              {item.icon ? (
                <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-xs bg-primary-soft text-link">
                  <item.icon className="size-4" strokeWidth={ICON_STROKE} />
                </span>
              ) : null}
              <span className="truncate">{item.title}</span>
            </span>
            <ChevronDown
              className="size-5 shrink-0 text-text-3 transition-transform duration-200 ease-standard group-open:rotate-180 group-open:text-link"
              strokeWidth={ICON_STROKE}
              aria-hidden="true"
            />
          </summary>
          <div className="animate-fade-in px-2 pb-4 text-body leading-relaxed text-text-2">{item.content}</div>
        </details>
      ))}
    </div>
  );
}
