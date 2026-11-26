import type { ReactNode } from "react";

export interface FeatureStripItem {
  id: string;
  icon: ReactNode;
  title: string;
  text: string;
}

/** One continuous strip of real shop facts (shipping, pickup, payment): square icon frames and plain text, divided by lines, not a row of cards. */
export function FeatureStrip({ items, className = "" }: { items: readonly FeatureStripItem[]; className?: string }) {
  return (
    <ul className={`m-0 grid list-none grid-cols-1 overflow-hidden rounded-md border border-line bg-panel p-0 sm:grid-cols-2 lg:grid-cols-4 ${className}`}>
      {items.map((item) => (
        <li
          key={item.id}
          className="flex min-w-0 items-center gap-3.5 border-b border-line px-4 py-4 last:border-b-0 sm:max-lg:[&:nth-child(odd)]:border-e sm:max-lg:[&:nth-last-child(-n+2)]:border-b-0 lg:border-b-0 lg:border-e lg:last:border-e-0"
        >
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-sm border-2 border-blue text-blue-text">
            {item.icon}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <b className="text-sm font-extrabold text-fg">{item.title}</b>
            <span className="text-xs text-muted">{item.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
