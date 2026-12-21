import type { LucideIcon } from "lucide-react";
import { ActionElement, type ActionElementProps } from "./ActionElement";
import { buttonClass, type ButtonVariant } from "./Button";
import { Tooltip } from "./Tooltip";
import { cx, ICON_STROKE, type Size } from "./variants";

const ICON: Record<Size, string> = { sm: "size-4", md: "size-5", lg: "size-5" };

export interface IconButtonProps extends Omit<ActionElementProps, "children" | "busy" | "aria-label"> {
  icon: LucideIcon;
  /** Accessible name and tooltip text. */
  label: string;
  variant?: Exclude<ButtonVariant, "link">;
  size?: Size;
  /** Count bubble (cart, wishlist); hidden when 0 or missing. */
  count?: number;
  /** Flips the icon in right-to-left layouts (arrows, chevrons). */
  flipInRtl?: boolean;
  /** Where the tooltip opens; "bottom" for buttons at the top edge of a panel (drawer and dialog close). */
  tooltipSide?: "top" | "bottom";
  /** Horizontal alignment of the tooltip; use "end" for buttons near the trailing edge. */
  tooltipAlign?: "center" | "end" | "start";
}

export function IconButton({
  icon: Icon,
  label,
  variant = "ghost",
  size = "md",
  count,
  flipInRtl = false,
  tooltipSide = "top",
  tooltipAlign = "center",
  disabled = false,
  className,
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip label={label} side={tooltipSide} align={tooltipAlign}>
      <ActionElement {...rest} disabled={disabled} aria-label={label} className={buttonClass(variant, size, disabled, className, true)}>
        <Icon className={cx(ICON[size], flipInRtl && "rtl:rotate-180")} strokeWidth={ICON_STROKE} aria-hidden="true" />
        {count ? (
          <span
            aria-hidden="true"
            className="absolute -end-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-caption font-semibold tabular-nums text-on-primary"
          >
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </ActionElement>
    </Tooltip>
  );
}
