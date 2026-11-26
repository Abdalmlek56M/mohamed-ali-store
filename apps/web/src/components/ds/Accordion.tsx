import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cx, ICON_STROKE } from "./variants";

export interface AccordionItem {
  id: string;
  title: string;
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
        <details key={item.id} name={name} open={item.defaultOpen} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 text-h4 text-text transition-colors duration-120 ease-standard hover:text-link">
            {item.title}
            <ChevronDown
              className="size-5 shrink-0 text-text-3 transition-transform duration-200 ease-standard group-open:rotate-180"
              strokeWidth={ICON_STROKE}
              aria-hidden="true"
            />
          </summary>
          <div className="pb-4 text-body text-text-2">{item.content}</div>
        </details>
      ))}
    </div>
  );
}
