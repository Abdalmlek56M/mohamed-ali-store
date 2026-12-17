import { ArrowRight, type LucideIcon } from "lucide-react";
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

/** UpToDate-inspired silky category card: soft surface, official flagship PNG with gentle hover motion, title + rotating arrow pill. */
export function CategoryTile({ name, href, icon: Icon, imageSrc, className }: CategoryTileProps) {
  return (
    <Link
      href={href}
      className={cx(
        "group/tile flex flex-col gap-3 rounded-md border-0 bg-surface p-3 shadow-xs transition-[transform,box-shadow] duration-300 ease-standard hover:-translate-y-1 hover:shadow-md",
        className
      )}
    >
      <span className="relative flex h-32 w-full items-center justify-center overflow-hidden rounded-sm bg-surface-2/60 p-2 sm:h-36">
        {imageSrc ? (
          <Image
            src={imageSrc}
            alt=""
            fill
            sizes="(min-width: 1280px) 192px, 150px"
            className="object-contain p-2 transition-transform duration-500 ease-standard group-hover/tile:scale-105 group-hover/tile:-rotate-1"
          />
        ) : (
          <span className="inline-flex size-16 items-center justify-center rounded-full bg-surface text-text-2 shadow-xs transition-colors duration-300 ease-standard group-hover/tile:bg-primary-soft group-hover/tile:text-link">
            <Icon className="size-8" strokeWidth={ICON_STROKE} aria-hidden="true" />
          </span>
        )}
      </span>
      <span className="flex items-center justify-between gap-2 px-1">
        <span className="line-clamp-1 text-body font-bold text-text transition-colors duration-300 ease-standard group-hover/tile:text-link">
          {name}
        </span>
        <span
          aria-hidden="true"
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-text-2 transition-[background-color,color,transform] duration-300 ease-standard group-hover/tile:bg-primary group-hover/tile:text-on-primary group-hover/tile:-rotate-45 rtl:group-hover/tile:rotate-45"
        >
          <ArrowRight className="size-3.5 rtl:rotate-180" strokeWidth={ICON_STROKE} />
        </span>
      </span>
    </Link>
  );
}
