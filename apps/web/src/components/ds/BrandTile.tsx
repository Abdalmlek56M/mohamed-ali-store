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
        "relative flex h-16 items-center justify-center rounded-md border border-border bg-surface px-4 transition-[border-color,box-shadow] duration-200 ease-standard hover:border-border-strong hover:shadow-md",
        className
      )}
    >
      {logoSrc ? (
        <Image src={logoSrc} alt="" fill sizes="160px" className="object-contain p-4" />
      ) : (
        <span dir="auto" className="truncate font-display text-h4 font-bold text-text-2">
          {name}
        </span>
      )}
    </Link>
  );
}
