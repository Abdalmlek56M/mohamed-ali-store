import type { ReactNode } from "react";
import { ChoiceSquareMarker } from "@/components/ui/ChoiceRow";
import { ChevronDownIcon } from "@/components/ui/icons";

/** One collapsible group of the catalog filter sidebar: a title row with the number of active choices, the options below. */
export function FilterSection({
  title,
  activeCount = 0,
  defaultOpen = true,
  children
}: {
  title: string;
  activeCount?: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group border-b border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-extrabold text-fg transition-colors duration-150 hover:text-blue-text [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          {title}
          {activeCount > 0 ? (
            <span aria-hidden="true" className="price-num flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] bg-blue px-1 text-[11px] font-extrabold leading-none text-on-blue">
              {activeCount}
            </span>
          ) : null}
        </span>
        <span aria-hidden="true" className="text-muted transition-transform duration-150 group-open:rotate-180">
          <ChevronDownIcon size={16} />
        </span>
      </summary>
      <div className="flex flex-col gap-0.5 pb-4">{children}</div>
    </details>
  );
}

/** A choice inside a filter group: square marker with a diagonal tick, the label and the number of matching items. */
export function FilterOption({
  label,
  count,
  checked,
  onChange,
  indent = false
}: {
  label: string;
  count?: number;
  checked: boolean;
  onChange: () => void;
  indent?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={onChange}
      className={`flex min-h-9 w-full items-center gap-2.5 rounded-sm px-1 text-start text-[13px] transition-colors duration-150 hover:bg-panel-raised ${
        checked ? "font-extrabold text-fg" : "font-medium text-muted hover:text-fg"
      } ${indent ? "ps-6" : ""}`}
    >
      <span className="flex items-center">
        <ChoiceSquareMarker checked={checked} />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined ? <span className="price-num shrink-0 text-xs font-bold text-muted">{count}</span> : null}
    </button>
  );
}
