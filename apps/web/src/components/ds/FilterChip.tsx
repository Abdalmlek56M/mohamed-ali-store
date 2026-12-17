import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cx, ICON_STROKE } from "./variants";

interface FilterChipProps {
  label: string;
  /** Adds a remove button (active filters). */
  onRemove?: () => void;
  /** Makes the chip a toggle button instead (quick filters). */
  onToggle?: () => void;
  selected?: boolean;
  disabled?: boolean;
  className?: string;
}

const BASE = "inline-flex h-8 items-center gap-1 rounded-full border text-small font-medium transition-[background-color,border-color,color,transform] duration-200 ease-standard active:scale-[0.98]";

export function FilterChip({ label, onRemove, onToggle, selected = false, disabled = false, className }: FilterChipProps) {
  const t = useTranslations("ds");

  if (onToggle) {
    return (
      <button
        type="button"
        aria-pressed={selected}
        disabled={disabled}
        onClick={onToggle}
        className={cx(
          BASE,
          "px-3",
          selected ? "border-primary bg-primary-soft text-link" : "border-border-strong bg-surface text-text hover:border-text-3 hover:bg-surface-2",
          disabled && "cursor-not-allowed border-border bg-surface-3 text-text-3 hover:border-border hover:bg-surface-3",
          className
        )}
      >
        {label}
      </button>
    );
  }

  return (
    <span className={cx(BASE, "border-transparent bg-primary-soft text-link", onRemove ? "ps-3 pe-1" : "px-3", className)}>
      {label}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${t("remove")}: ${label}`}
          className="inline-flex size-6 items-center justify-center rounded-xs transition-colors duration-120 ease-standard hover:bg-primary/20"
        >
          <X className="size-4" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </button>
      ) : null}
    </span>
  );
}
