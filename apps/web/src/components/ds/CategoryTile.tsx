import type { LucideIcon } from "lucide-react";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { cx, ICON_STROKE } from "./variants";

interface CategoryTileProps {
  name: string;
  href: string;
  icon: LucideIcon;
  /** Optional real product/category photo (clean circular showcase). */
  imageSrc?: string;
  /** Number of items (kept optional for compact circular look). */
  count?: number;
  className?: string;
}

/** Frameless modern circular category showcase: silky hover lift, circular photo/icon halo, clean bold title underneath. */
export function CategoryTile({ name, href, icon: Icon, imageSrc, className }: CategoryTileProps) {
  return (
    <Link
      href={href}
      className={cx(
        "group/tile flex flex-col items-center gap-3 p-2 text-center transition-transform duration-300 ease-standard hover:-translate-y-1.5",
        className
      )}
    >
      <span className="relative flex size-28 items-center justify-center overflow-hidden rounded-full border border-border/70 bg-surface shadow-sm transition-[border-color,box-shadow,background-color] duration-300 ease-standard group-hover/tile:border-primary/50 group-hover/tile:shadow-md sm:size-32">
        {imageSrc ? (
          <Image
            src={imageSrc}
            alt=""
            fill
            sizes="140px"
            className="object-contain p-3.5 drop-shadow-xs transition-transform duration-500 ease-standard group-hover/tile:scale-110"
          />
        ) : (
          <span className="inline-flex size-full items-center justify-center bg-primary-soft/50 text-link transition-colors duration-300 ease-standard group-hover/tile:bg-primary group-hover/tile:text-on-primary">
            <Icon className="size-10 transition-transform duration-300 ease-standard group-hover/tile:scale-110" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        )}
      </span>
      <span className="line-clamp-2 max-w-32 text-body font-semibold text-text transition-colors duration-300 ease-standard group-hover/tile:text-link">
        {name}
      </span>
    </Link>
  );
}
