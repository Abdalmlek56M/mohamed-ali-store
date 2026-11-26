import { ArrowRight, type LucideIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cx, ICON_STROKE } from "./variants";

interface RangeTileProps {
  /** The range in words and figures ("Under 5,000 EGP"); set in the figure face. */
  label: string;
  /** What opens ("View items"). */
  caption: string;
  href: string;
  icon: LucideIcon;
  className?: string;
}

/** A price band that opens the catalog filtered to it. */
export function RangeTile({ label, caption, href, icon: Icon, className }: RangeTileProps) {
  return (
    <Link
      href={href}
      className={cx(
        "group/tile flex items-center gap-4 rounded-md border border-border bg-surface p-4 transition-[border-color,box-shadow] duration-200 ease-standard hover:border-border-strong hover:shadow-md",
        className
      )}
    >
      <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-link transition-colors duration-120 ease-standard group-hover/tile:bg-primary group-hover/tile:text-on-primary">
        <Icon className="size-6" strokeWidth={ICON_STROKE} aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span dir="auto" className="font-price text-h4 tabular-nums text-text">
          <bdi>{label}</bdi>
        </span>
        <span className="text-small text-text-3">{caption}</span>
      </span>
      <ArrowRight className="size-5 shrink-0 text-text-3 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />
    </Link>
  );
}
