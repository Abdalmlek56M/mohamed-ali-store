import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ICON_STROKE } from "./variants";

export interface BreadcrumbItem {
  label: string;
  /** Omit on the last item (the current page). */
  href?: string;
}

/** Home › Category › Item. The last item is the current page and truncates. */
export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  const t = useTranslations("ds");
  return (
    <nav aria-label={t("breadcrumb")}>
      <ol className="flex min-w-0 items-center gap-1 text-small text-text-2">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${index}-${item.label}`} className="flex min-w-0 items-center gap-1">
              {item.href && !last ? (
                <Link href={item.href} className="whitespace-nowrap rounded-xs hover:text-link hover:underline">
                  {item.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className="max-w-48 truncate font-medium text-text sm:max-w-80">
                  {item.label}
                </span>
              )}
              {last ? null : <ChevronRight className="size-4 shrink-0 text-text-3 rtl:rotate-180" strokeWidth={ICON_STROKE} aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
