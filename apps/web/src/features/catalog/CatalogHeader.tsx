import { BadgeCheck, Layers, Tag } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { cx, ICON_STROKE } from "@/components/ds/variants";
import { Link } from "@/i18n/navigation";
import { categoryPath, type CategoryNode } from "@/lib/categories";
import { localizedName } from "@/lib/localized-name";
import { catalogHref, type CatalogState } from "./catalog-query";

interface CatalogHeaderProps {
  state: CatalogState;
  tree: CategoryNode[];
  category: CategoryNode | undefined;
  title: string;
  total: number;
}

/** Grounded catalog header: breadcrumbs, title + result count pill, and a sleek segmented All / New / Used control. */
export async function CatalogHeader({ state, tree, category, title, total }: CatalogHeaderProps) {
  const [t, tDs, locale] = await Promise.all([getTranslations("catalog"), getTranslations("ds"), getLocale()]);
  const trail = (category ? categoryPath(tree, category.id) : []).map((node) => ({
    label: localizedName(node, locale),
    href: catalogHref(state, { category: node.slug, specs: {} })
  }));

  const conditionTabs = [
    { value: null as "New" | "Used" | null, label: t("filters.all"), icon: Layers },
    { value: "New" as const, label: tDs("new"), icon: BadgeCheck },
    { value: "Used" as const, label: tDs("used"), icon: Tag }
  ];

  return (
    <header className="flex flex-col gap-4">
      <Breadcrumbs
        items={[
          { label: t("home"), href: "/" },
          ...trail,
          ...(trail.at(-1)?.label === title ? [] : [{ label: title }])
        ]}
      />
      <div className="flex flex-col gap-4 rounded-2xl bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-h2 text-text md:text-h1">{title}</h1>
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1 text-small font-medium text-text-2">
            <span className="font-price font-bold text-text">{total}</span>
            <span>{t("products", { count: total })}</span>
          </span>
        </div>

        <nav aria-label={t("filters.condition")} className="inline-flex w-full items-center gap-1 rounded-2xl bg-surface-2 p-1 sm:w-auto">
          {conditionTabs.map(({ value, label, icon: Icon }) => {
            const active = (state.condition ?? null) === value;
            return (
              <Link
                key={value ?? "all"}
                href={catalogHref(state, { condition: value, page: 1 })}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-small font-semibold transition-[background-color,color,box-shadow] duration-200 ease-standard sm:flex-none",
                  active
                    ? "bg-primary text-on-primary shadow-xs"
                    : "text-text-2 hover:bg-surface hover:text-link"
                )}
              >
                <Icon className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
