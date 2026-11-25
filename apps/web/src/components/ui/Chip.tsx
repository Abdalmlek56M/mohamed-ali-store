import type { ComponentType, ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { CloseIcon } from "./icons";

export type ChipIcon = ComponentType<{ size?: number }>;

const CHIP_BASE =
  "chip inline-flex min-h-9 max-sm:min-h-11 max-w-full items-center gap-1.5 rounded-sm border border-line-strong bg-panel px-3 text-[13px] font-bold text-fg select-none disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled disabled:text-disabled-text";

export interface ChipProps {
  selected?: boolean;
  disabled?: boolean;
  icon?: ChipIcon;
  /** Secondary tag or add-on price shown on the end side (e.g. "+ 700 ج.م" or count). */
  meta?: ReactNode;
  /** Optional clear/remove handler when used as an active filter chip. */
  onRemove?: () => void;
  removeLabel?: string;
  onClick?: () => void;
  className?: string;
  children: ReactNode;
}

/**
 * Interactive filter, option, or bundle add-on chip (`brief.md §4 & §6`).
 * Outlined in `--line-strong`, switches to `--blue` outline + `--blue-soft` fill when selected.
 */
export function Chip({
  selected = false,
  disabled = false,
  icon: Icon,
  meta,
  onRemove,
  removeLabel,
  onClick,
  className = "",
  children
}: ChipProps) {
  if (onRemove && selected) {
    return (
      <span
        data-selected="true"
        className={`${CHIP_BASE} pe-1.5 ${className}`}
      >
        {Icon ? (
          <span aria-hidden="true" className="inline-flex text-blue-text">
            <Icon size={15} />
          </span>
        ) : null}
        <span>{children}</span>
        {meta ? <span className="price-num text-xs font-extrabold text-cyan-text">{meta}</span> : null}
        <button
          type="button"
          aria-label={removeLabel}
          onClick={onRemove}
          className="ms-0.5 inline-flex size-6 items-center justify-center rounded-sm text-muted hover:bg-panel-raised hover:text-fg"
        >
          <CloseIcon size={14} />
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={`${CHIP_BASE}${className ? ` ${className}` : ""}`}
    >
      {Icon ? (
        <span aria-hidden="true" className={`inline-flex ${selected ? "text-blue-text" : "text-muted"}`}>
          <Icon size={15} />
        </span>
      ) : null}
      <span>{children}</span>
      {meta ? (
        <span className={`price-num text-xs font-extrabold ${selected ? "text-cyan-text" : "text-muted"}`}>
          {meta}
        </span>
      ) : null}
    </button>
  );
}

export interface ChipLinkProps {
  href: string;
  selected?: boolean;
  icon?: ChipIcon;
  meta?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** URL-backed filter chip rendered as a real `<Link>`. */
export function ChipLink({ href, selected = false, icon: Icon, meta, className = "", children }: ChipLinkProps) {
  return (
    <Link
      href={href}
      aria-current={selected ? "true" : undefined}
      data-selected={selected ? "true" : undefined}
      className={`${CHIP_BASE}${className ? ` ${className}` : ""}`}
    >
      {Icon ? (
        <span aria-hidden="true" className={`inline-flex ${selected ? "text-blue-text" : "text-muted"}`}>
          <Icon size={15} />
        </span>
      ) : null}
      <span>{children}</span>
      {meta ? (
        <span className={`price-num text-xs font-extrabold ${selected ? "text-cyan-text" : "text-muted"}`}>
          {meta}
        </span>
      ) : null}
    </Link>
  );
}
