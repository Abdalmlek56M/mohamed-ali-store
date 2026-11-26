import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx, ICON_STROKE } from "./variants";

interface FeatureItemProps {
  icon: LucideIcon;
  title: string;
  text?: string;
  /** Extra content under the line (payment marks). */
  children?: ReactNode;
  className?: string;
}

/** Icon, title and one line: the strip under the banner (delivery, warranty, support). */
export function FeatureItem({ icon: Icon, title, text, children, className }: FeatureItemProps) {
  return (
    <div className={cx("flex items-center gap-3", className)}>
      <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-link">
        <Icon className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-col">
        <p className="text-body font-semibold text-text">{title}</p>
        {text ? <p className="text-small text-text-3">{text}</p> : null}
        {children}
      </div>
    </div>
  );
}
