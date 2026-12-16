import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { cx } from "./variants";

interface BrandTileProps {
  name: string;
  href: string;
  /** Logo image; without it the brand name is set in the display face. */
  logoSrc?: string;
  className?: string;
}

export function BrandTile({ name, href, logoSrc, className }: BrandTileProps) {
  return (
    <Link
      href={href}
      aria-label={name}
      className={cx(
        "group/brand relative flex h-24 items-center justify-center rounded-md border border-border/70 bg-surface px-5 shadow-xs transition-[transform,border-color,box-shadow] duration-300 ease-standard hover:-translate-y-1 hover:border-primary/45 hover:shadow-md sm:h-28",
        className
      )}
    >
      {logoSrc ? (
        <Image
          src={logoSrc}
          alt=""
          fill
          sizes="220px"
          className="object-contain p-3.5 transition-transform duration-300 ease-standard group-hover/brand:scale-105"
        />
      ) : (
        <span dir="auto" className="truncate font-display text-h3 font-bold text-text-2 transition-colors duration-300 group-hover/brand:text-link">
          {name}
        </span>
      )}
    </Link>
  );
}
