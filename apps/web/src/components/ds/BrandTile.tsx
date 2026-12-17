import Image from "next/image";
import { Link } from "@/i18n/navigation";
import { cx } from "./variants";

interface BrandTileProps {
  name: string;
  href: string;
  /** Official brand logo image (SVG or PNG). */
  logoSrc?: string;
  className?: string;
}

/** Compact silky brand card: verified official logo mark + uniform category-matched typography. */
export function BrandTile({ name, href, logoSrc, className }: BrandTileProps) {
  return (
    <Link
      href={href}
      aria-label={name}
      className={cx(
        "group/brand flex h-24 flex-col items-center justify-center gap-2 rounded-2xl border-0 bg-surface px-3.5 py-3 text-center shadow-xs transition-[transform,box-shadow] duration-300 ease-standard hover:-translate-y-0.5 hover:shadow-md sm:h-26",
        className
      )}
    >
      {logoSrc ? (
        <span className="relative flex h-9 w-24 items-center justify-center">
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
        dir="ltr"
        className="max-w-full truncate font-sans text-small font-bold tracking-normal text-text transition-colors duration-300 ease-standard group-hover/brand:text-link"
      >
        {name}
      </span>
    </Link>
  );
}
