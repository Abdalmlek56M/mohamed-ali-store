import { useLocale } from "next-intl";
import { categoryHref } from "@/components/layout/nav-links";
import { Link } from "@/i18n/navigation";
import { localizedName } from "@/lib/localized-name";

export interface DirectoryCategory {
  id: string;
  slug: string;
  name: string;
  nameEn?: string | null;
  availableCount?: number | null;
  children?: readonly DirectoryCategory[];
}

/**
 * Text-only Category Directory (`brief.md §4` + owner spec):
 * Displays categories and subcategories in dense text columns; shows `availableCount` ONLY when present on `CategoryView`, leaving zero empty gap when absent.
 */
export function CategoryDirectory({
  categories,
  title,
  getCategoryHref = categoryHref,
  className = ""
}: {
  categories: readonly DirectoryCategory[];
  title?: string;
  getCategoryHref?: (slug: string) => string;
  className?: string;
}) {
  const locale = useLocale();
  if (categories.length === 0) return null;

  return (
    <section className="flex flex-col gap-4">
      {title ? (
        <div className="flex flex-col gap-2">
          <h2 className="m-0 type-section-title">{title}</h2>
          <div className="diagonal-divider" />
        </div>
      ) : null}

      <div className={`grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 ${className}`}>
        {categories.map((cat) => {
          const count = typeof cat.availableCount === "number" ? cat.availableCount : null;
          return (
            <div key={cat.slug} className="flex min-w-0 flex-col gap-1.5 border-s border-line ps-3">
              <Link
                href={getCategoryHref(cat.slug)}
                className="inline-flex items-baseline gap-1.5 text-sm font-extrabold text-fg transition-colors duration-150 hover:text-blue-text"
              >
                <span className="truncate">{localizedName(cat, locale)}</span>
                {count !== null ? <span className="price-num shrink-0 text-xs font-bold text-muted">({count})</span> : null}
              </Link>

              {cat.children && cat.children.length > 0 ? (
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {cat.children.map((sub) => {
                    const subCount = typeof sub.availableCount === "number" ? sub.availableCount : null;
                    return (
                      <li key={sub.slug}>
                        <Link
                          href={getCategoryHref(sub.slug)}
                          className="inline-flex max-w-full items-baseline gap-1 text-xs text-muted transition-colors duration-150 hover:text-fg"
                        >
                          <span className="truncate">{localizedName(sub, locale)}</span>
                          {subCount !== null ? <span className="price-num shrink-0 text-[11px] font-bold">({subCount})</span> : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}
