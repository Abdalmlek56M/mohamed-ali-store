import { CategoryIcon } from "@/components/ui/category-icon";
import { Link } from "@/i18n/navigation";

export interface CategoryTileProps {
  href: string;
  name: string;
  slug: string;
  icon?: string | null;
  /** "38 قطعة"; omitted when the count is unknown. */
  countLabel?: string;
  className?: string;
}

/** Category tile of the home page: an icon in a monitor-frame square, the name and the number of items; the frame fills blue on hover. */
export function CategoryTile({ href, name, slug, icon = null, countLabel, className = "" }: CategoryTileProps) {
  return (
    <Link
      href={href}
      className={`group flex min-w-0 flex-col items-center gap-3 rounded-md border border-line bg-panel px-3 py-5 text-center no-underline transition-[border-color,transform,background-color] duration-150 hover:-translate-y-0.5 hover:border-blue hover:bg-panel-raised motion-reduce:hover:translate-y-0 ${className}`}
    >
      <span
        aria-hidden="true"
        className="flex size-14 items-center justify-center rounded-sm border-2 border-line-strong text-blue-text transition-colors duration-150 group-hover:border-blue group-hover:bg-blue group-hover:text-on-blue"
      >
        <CategoryIcon slug={slug} icon={icon} size={28} />
      </span>
      <span className="flex min-w-0 max-w-full flex-col gap-0.5">
        <span className="truncate text-sm font-extrabold text-fg">{name}</span>
        {countLabel ? <span className="type-label">{countLabel}</span> : null}
      </span>
    </Link>
  );
}
