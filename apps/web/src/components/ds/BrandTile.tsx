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

/** Silky UpToDate-inspired brand card: crisp logo mark + brand name, gentle lift and ambient shadow on hover. */
export function BrandTile({ name, href, logoSrc, className }: BrandTileProps) {
  return (
    <Link
      href={href}
      aria-label={name}
      className={cx(
        "group/brand flex flex-col items-center justify-center gap-2.5 rounded-md border-0 bg-surface px-4 py-5 text-center shadow-xs transition-[transform,box-shadow] duration-300 ease-standard hover:-translate-y-1 hover:shadow-md",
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
        dir="auto"
        className={cx(
          "max-w-full truncate font-semibold text-text transition-colors duration-300 ease-standard group-hover/brand:text-link",
          logoSrc ? "text-small tracking-wide" : "font-display text-h4"
        )}
      >
        {name}
      </span>
    </Link>
  );
}
