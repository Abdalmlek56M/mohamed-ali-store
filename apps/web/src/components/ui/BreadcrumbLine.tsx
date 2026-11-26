import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export interface BreadcrumbSegment {
  label: string;
  href?: string;
}

export interface BreadcrumbLineProps {
  items: readonly BreadcrumbSegment[];
  backHref?: string;
  backLabel?: string;
  ariaLabel?: string;
  titleDir?: "ltr" | "rtl" | "auto";
  className?: string;
}

/**
 * Counter breadcrumb (`brief.md §4.1`):
 * A back link plus the category path as one small text line; a long last segment is cut at its end with an ellipsis.
 */
export function BreadcrumbLine({
  items,
  backHref,
  backLabel,
  ariaLabel,
  titleDir,
  className = ""
}: BreadcrumbLineProps) {
  const tc = useTranslations("common");
  if (items.length === 0 && !backHref) return null;

  const fallbackBack = [...items].reverse().find((item) => Boolean(item.href))?.href ?? "/";
  const resolvedBackHref = backHref ?? fallbackBack;
  const resolvedBackLabel = backLabel ?? tc("back");

  return (
    <nav aria-label={ariaLabel} className={`flex min-w-0 items-center gap-2.5 text-xs text-muted ${className}`}>
      <Link
        href={resolvedBackHref}
        className="inline-flex shrink-0 items-center gap-1 font-extrabold text-blue-text decoration-2 underline-offset-4 hover:underline"
      >
        <span aria-hidden="true" className="rtl:rotate-180">←</span>
        <span>{resolvedBackLabel}</span>
      </Link>
      {items.length > 0 ? (
        <>
          <span aria-hidden="true" className="h-3 w-px shrink-0 bg-line-strong" />
          <ol className="m-0 flex min-w-0 flex-1 list-none items-center gap-1.5 overflow-hidden whitespace-nowrap p-0">
            {items.map((item, index) => (
              <li
                key={`${item.label}-${index}`}
                className={`flex items-center gap-1.5 ${index === items.length - 1 ? "min-w-0 flex-1" : "shrink-0"}`}
              >
                {index > 0 ? <span aria-hidden="true" className="text-line-strong">›</span> : null}
                {item.href ? (
                  <Link href={item.href} className="hover:text-fg hover:underline">
                    {item.label}
                  </Link>
                ) : (
                  <span aria-current="page" dir={titleDir} className="block min-w-0 flex-1 truncate font-semibold text-fg">
                    {item.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </nav>
  );
}
