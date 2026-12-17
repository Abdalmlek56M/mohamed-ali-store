import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { cx } from "./variants";

interface BrandTileProps {
  name: string;
  href: string;
  /** Official brand logo image (SVG or PNG); without it the brand name is rendered cleanly. */
  logoSrc?: string;
  className?: string;
}

/** Compact silky brand card: crisp logo mark + brand name, gentle lift and soft shadow on hover. */
export function BrandTile({ name, href, logoSrc, className }: BrandTileProps) {
  return (
    <Link
      href={href}
      aria-label={name}
      className={cx(
        "group/brand flex h-22 flex-col items-center justify-center gap-1.5 rounded-2xl border-0 bg-surface px-3.5 py-3 text-center shadow-xs transition-[transform,box-shadow] duration-300 ease-standard hover:-translate-y-0.5 hover:shadow-md sm:h-24",
        className
      )}
    >
      {logoSrc ? (
        <span className="relative flex h-8 w-24 items-center justify-center">
          <Image
            src={logoSrc}
            alt=""
            fill
            sizes="96px"
            unoptimized={logoSrc.endsWith(".svg")}
            className="object-contain transition-transform duration-300 ease-standard group-hover/brand:scale-105"
          />
        </span>
      ) : null}
      <span
        dir="auto"
        className={cx(
          "max-w-full truncate font-semibold text-text transition-colors duration-300 ease-standard group-hover/brand:text-link",
          logoSrc ? "text-caption tracking-wide" : "font-display text-body"
        )}
      >
        {name}
      </span>
    </Link>
  );
}
