import { ChevronRight, type LucideIcon } from "lucide-react";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { cx, ICON_STROKE } from "./variants";

interface CategoryTileProps {
  name: string;
  href: string;
  icon: LucideIcon;
  /** Optional flagship studio hardware image (frameless floating look). */
  imageSrc?: string;
  /** Kept optional for compatibility. */
  count?: number;
  className?: string;
}

/** 100% frameless flagship category showcase: zero outer box/border/zoom, crisp floating hardware visual, calm text color shift on hover. */
export function CategoryTile({ name, href, icon: Icon, imageSrc, className }: CategoryTileProps) {
  return (
    <Link
      href={href}
      className={cx(
        "group/tile flex flex-col items-center gap-3 px-2 py-3 text-center transition-colors duration-300 ease-standard",
        className
      )}
    >
      <span className="relative flex h-32 w-full items-center justify-center sm:h-36">
        {imageSrc ? (
          <Image
            src={imageSrc}
            alt=""
            fill
            sizes="(min-width: 1280px) 180px, 140px"
            className="object-contain p-1 drop-shadow-sm"
          />
        ) : (
          <span className="inline-flex size-24 items-center justify-center rounded-full bg-surface text-text-2 shadow-xs transition-colors duration-300 ease-standard group-hover/tile:bg-primary-soft group-hover/tile:text-link">
            <Icon className="size-10" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        )}
      </span>
      <span className="inline-flex items-center justify-center gap-1 text-body font-bold text-text transition-colors duration-300 ease-standard group-hover/tile:text-link">
        <span className="line-clamp-1">{name}</span>
        <ChevronRight className="size-4 shrink-0 opacity-0 transition-opacity duration-300 ease-standard group-hover/tile:opacity-100 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
      </span>
    </Link>
  );
}
