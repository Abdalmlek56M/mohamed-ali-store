import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cx, ICON_STROKE } from "./variants";

interface CategoryTileProps {
  name: string;
  href: string;
  icon: LucideIcon;
  /** Number of items; shown as "{count} items". */
  count?: number;
  className?: string;
}

export function CategoryTile({ name, href, icon: Icon, count, className }: CategoryTileProps) {
  const t = useTranslations("ds");
  return (
    <Link
      href={href}
      className={cx(
        "group/tile flex flex-col items-center gap-3 rounded-md border border-border bg-surface p-4 text-center transition-[border-color,box-shadow] duration-200 ease-standard hover:border-border-strong hover:shadow-md",
        className
      )}
    >
      <span className="inline-flex size-14 items-center justify-center rounded-full bg-primary-soft text-link transition-colors duration-120 ease-standard group-hover/tile:bg-primary group-hover/tile:text-on-primary">
        <Icon className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-body font-semibold text-text">{name}</span>
        {count !== undefined ? <span className="text-caption text-text-3">{t("items", { count })}</span> : null}
      </span>
    </Link>
  );
}
