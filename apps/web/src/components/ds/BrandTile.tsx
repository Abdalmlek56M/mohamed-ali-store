import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { cx } from "./variants";

interface BrandTileProps {
  name: string;
  href: string;
  /** Official brand logo image (SVG or PNG). */
  logoSrc?: string;
  /** Optional localized product count badge (e.g. "12 products"). */
  countLabel?: string;
  className?: string;
}

/** Compact silky brand card: verified official logo mark, exact English category typography, stationary hit-box (zero jitter), and optional product count. */
export function BrandTile({ name, href, logoSrc, countLabel, className }: BrandTileProps) {
  return (
    <Link
      href={href}
      aria-label={name}
      className={cx(
        "group/brand flex min-h-26 flex-col items-center justify-center gap-1.5 rounded-2xl border-0 bg-surface px-3.5 py-3 text-center shadow-xs ring-1 ring-transparent transition-[box-shadow,border-color,background-color] duration-300 ease-standard hover:shadow-md hover:ring-link/20 sm:min-h-28",
        className
      )}
    >
      {logoSrc ? (
        <span className="relative flex h-8 w-28 items-center justify-center px-1 sm:h-9 sm:w-32">
          <Image
            src={logoSrc}
            alt=""
            fill
            sizes="128px"
            unoptimized={logoSrc.endsWith(".svg")}
            className="object-contain p-0.5 transition-transform duration-300 ease-standard group-hover/brand:scale-105"
          />
        </span>
      ) : null}
      <span
        dir="ltr"
        className="max-w-full truncate font-price text-small font-bold tracking-normal text-text transition-colors duration-300 ease-standard group-hover/brand:text-link"
      >
        {name}
      </span>
      {countLabel ? (
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-text-3 transition-colors duration-200 group-hover/brand:bg-primary-soft group-hover/brand:text-link">
          {countLabel}
        </span>
      ) : null}
    </Link>
  );
}
