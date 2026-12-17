import { ChevronRight, type LucideIcon } from "lucide-react";
import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { cx, ICON_STROKE } from "./variants";

interface CategoryTileProps {
  name: string;
  href: string;
  icon: LucideIcon;
  /** Official transparent flagship hardware cutout PNG. */
  imageSrc?: string;
  /** Optional product count badge. */
  count?: number;
  className?: string;
}

/** Mohamed Ali signature category tile: stationary hit-box (zero jitter), floating transparent hardware PNG, and sleek sliding chevron bar. */
export function CategoryTile({ name, href, icon: Icon, imageSrc, count, className }: CategoryTileProps) {
  return (
    <Link
      href={href}
      className={cx(
        "group/tile flex flex-col gap-3 rounded-2xl border-0 bg-surface p-3.5 shadow-xs ring-1 ring-transparent transition-[box-shadow,border-color,background-color] duration-300 ease-standard hover:shadow-md hover:ring-link/20",
        className
      )}
    >
      <span className="relative flex h-32 w-full items-center justify-center overflow-hidden rounded-xl bg-surface-2/65 p-2.5 sm:h-36">
        {imageSrc ? (
          <Image
            src={imageSrc}
            alt=""
            fill
            sizes="(min-width: 1280px) 192px, 150px"
            className="object-contain p-2 transition-transform duration-500 ease-standard group-hover/tile:scale-105"
          />
        ) : (
          <span className="inline-flex size-16 items-center justify-center rounded-2xl bg-surface text-text-2 shadow-xs transition-colors duration-300 ease-standard group-hover/tile:bg-primary-soft group-hover/tile:text-link">
            <Icon className="size-8" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        )}
      </span>
      <span className="flex items-center justify-between gap-2 px-1">
        <span className="flex min-w-0 flex-col">
          <span className="line-clamp-1 font-sans text-body font-bold text-text transition-colors duration-300 ease-standard group-hover/tile:text-link">
            {name}
          </span>
          {count != null && count > 0 ? (
            <span className="font-price text-[11px] font-medium text-text-3 tabular-nums">{count}</span>
          ) : null}
        </span>
        <span
          aria-hidden="true"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-primary-soft/75 text-link transition-[background-color,color,transform] duration-300 ease-standard group-hover/tile:translate-x-0.5 group-hover/tile:bg-primary group-hover/tile:text-on-primary rtl:group-hover/tile:-translate-x-0.5"
        >
          <ChevronRight className="size-4 rtl:rotate-180" strokeWidth={ICON_STROKE} />
        </span>
      </span>
    </Link>
  );
}
