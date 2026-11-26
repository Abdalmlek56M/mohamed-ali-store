import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx, ICON_STROKE } from "./variants";

interface FeatureItemProps {
  icon: LucideIcon;
  title: string;
  text?: string;
  /** Extra content under the line (payment marks). */
  children?: ReactNode;
  /** `sm` for a list beside a purchase box. */
  size?: "md" | "sm";
  className?: string;
}

/** Icon, title and one line: the strip under the banner (delivery, warranty, support). */
export function FeatureItem({ icon: Icon, title, text, children, size = "md", className }: FeatureItemProps) {
  return (
    <div className={cx("flex items-center gap-3", className)}>
      <span className={cx("inline-flex shrink-0 items-center justify-center rounded-full bg-primary-soft text-link", size === "sm" ? "size-9" : "size-12")}>
        <Icon className={size === "sm" ? "size-5" : "size-6"} strokeWidth={ICON_STROKE} aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-col">
        <p className={cx("font-semibold text-text", size === "sm" ? "text-small" : "text-body")}>{title}</p>
        {text ? <p className={cx("text-text-3", size === "sm" ? "text-caption" : "text-small")}>{text}</p> : null}
        {children}
      </div>
    </div>
  );
}
