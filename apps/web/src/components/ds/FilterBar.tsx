import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { FilterChip } from "./FilterChip";
import { TextField } from "./TextField";
import { cx } from "./variants";

export interface ActiveFilter {
  id: string;
  label: string;
}

interface FilterBarProps {
  search?: { value: string; onChange: (value: string) => void; label: string; placeholder?: string };
  /** Filter controls (Select, FilterChip toggles). */
  children?: ReactNode;
  active?: ActiveFilter[];
  onRemoveFilter?: (id: string) => void;
  onClearAll?: () => void;
  /** Buttons at the end (Export, Add). */
  actions?: ReactNode;
  className?: string;
}

/** Search, filter controls and the active filters above a DataTable. */
export function FilterBar({ search, children, active = [], onRemoveFilter, onClearAll, actions, className }: FilterBarProps) {
  const t = useTranslations("ds");
  return (
    <div className={cx("flex flex-col gap-3", className)}>
      <div className="flex flex-wrap items-center gap-3">
        {search ? (
          <TextField
            label={search.label}
            hideLabel
            type="search"
            startIcon={Search}
            placeholder={search.placeholder}
            value={search.value}
            onChange={(event) => search.onChange(event.target.value)}
            onClear={() => search.onChange("")}
            wrapperClassName="w-full sm:w-72"
          />
        ) : null}
        {children}
        {actions ? <div className="ms-auto flex items-center gap-2">{actions}</div> : null}
      </div>
      {active.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {active.map((filter) => (
            <FilterChip key={filter.id} label={filter.label} onRemove={onRemoveFilter ? () => onRemoveFilter(filter.id) : undefined} />
          ))}
          {onClearAll ? (
            <Button variant="link" size="sm" onClick={onClearAll}>
              {t("clearAll")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
