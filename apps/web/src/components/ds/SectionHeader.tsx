import { ArrowRight, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { cx, ICON_STROKE } from "./variants";

interface SectionHeaderProps {
  title: string;
  /** Optional sleek icon beside the section heading. */
  icon?: LucideIcon;
  /** "View all" link target. */
  href?: string;
  /** Extra controls at the end, e.g. pause toggle. */
  actions?: ReactNode;
  className?: string;
}

/** Section title with an optional sleek icon badge, "View All" link, and end controls. */
export function SectionHeader({ title, icon: Icon, href, actions, className }: SectionHeaderProps) {
  const t = useTranslations("ds");
  return (
    <div className={cx("flex items-center justify-between gap-4", className)}>
      <div className="flex items-center gap-3">
        {Icon ? (
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary-soft text-link">
            <Icon className="size-5" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        ) : null}
        <h2 className="font-display text-h2 text-text">{title}</h2>
      </div>
      <div className="flex items-center gap-3">
        {href ? (
          <Button href={href} variant="link" iconEnd={ArrowRight} flipIconEnd>
            {t("viewAll")}
          </Button>
        ) : null}
        {actions}
      </div>
    </div>
  );
}
