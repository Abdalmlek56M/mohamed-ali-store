import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { cx } from "./variants";

interface SectionHeaderProps {
  title: string;
  /** "View all" link target. */
  href?: string;
  /** Extra controls at the end, e.g. ProductRail's arrows. */
  actions?: ReactNode;
  className?: string;
}

/** Section title with an optional "View All" link and carousel arrows at the end. */
export function SectionHeader({ title, href, actions, className }: SectionHeaderProps) {
  const t = useTranslations("ds");
  return (
    <div className={cx("flex items-center justify-between gap-4", className)}>
      <h2 className="font-display text-h2 text-text">{title}</h2>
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
