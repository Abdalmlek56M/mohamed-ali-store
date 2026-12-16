import type { LucideIcon } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cx, ICON_STROKE } from "./variants";

interface CategoryTileProps {
  name: string;
  href: string;
  icon: LucideIcon;
  /** Optional real product/category photo (modern visual showcase card). */
  imageSrc?: string;
  /** Number of items; shown as "{count} items". */
  count?: number;
  className?: string;
}

export function CategoryTile({ name, href, icon: Icon, imageSrc, count, className }: CategoryTileProps) {
  const t = useTranslations("ds");
  return (
    <Link
      href={href}
      className={cx(
        "group/tile flex flex-col items-center gap-3 rounded-md border border-border/70 bg-surface p-3 text-center transition-[transform,border-color,box-shadow] duration-200 ease-standard hover:-translate-y-1 hover:border-primary/50 hover:shadow-md",
        className
      )}
    >
      {imageSrc ? (
        <span className="relative block aspect-square w-full overflow-hidden rounded-sm bg-photo/60 p-2">
          <Image
            src={imageSrc}
            alt=""
            fill
            sizes="(min-width: 1280px) 16vw, (min-width: 768px) 25vw, 42vw"
            className="object-contain p-1.5 drop-shadow-xs transition-transform duration-300 ease-standard group-hover/tile:scale-105"
          />
        </span>
      ) : (
        <span className="flex aspect-square w-full items-center justify-center rounded-sm bg-primary-soft/60 text-link transition-colors duration-150 ease-standard group-hover/tile:bg-primary group-hover/tile:text-on-primary">
          <Icon className="size-10 transition-transform duration-200 group-hover/tile:scale-110" strokeWidth={ICON_STROKE} aria-hidden="true" />
        </span>
      )}
      <span className="flex flex-col gap-0.5 px-1">
        <span className="text-body font-semibold text-text transition-colors duration-150 group-hover/tile:text-link">{name}</span>
        {count !== undefined ? <span className="text-caption text-text-3">{t("items", { count })}</span> : null}
      </span>
    </Link>
  );
}
