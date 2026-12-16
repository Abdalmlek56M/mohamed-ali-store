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

/** Breadcrumbs, the page title, result count, and prominent top-center New / Used quick-filter icon buttons. */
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
      <div className="flex flex-col gap-2">
        <Breadcrumbs
          items={[
            { label: t("home"), href: "/" },
            ...trail,
            // The category page's title is the category itself; do not repeat it in the trail.
            ...(trail.at(-1)?.label === title ? [] : [{ label: title }])
          ]}
        />
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="font-display text-h2 text-text md:text-h1">{title}</h1>
          <p className="text-body text-text-2">
            <span className="font-price font-semibold">{total}</span> {t("products", { count: total })}
          </p>
        </div>
      </div>

      {/* Prominent centered New / Used quick-filter icon cards */}
      <nav aria-label={t("filters.condition")} className="flex flex-wrap items-center justify-center gap-3">
        {conditionTabs.map(({ value, label, icon: Icon }) => {
          const active = (state.condition ?? null) === value;
          return (
            <Link
              key={value ?? "all"}
              href={catalogHref(state, { condition: value, page: 1 })}
              aria-current={active ? "page" : undefined}
              className={cx(
                "inline-flex min-w-28 items-center justify-center gap-2 rounded-md border px-5 py-2.5 text-body font-semibold transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-standard hover:-translate-y-0.5",
                active
                  ? "border-primary bg-primary text-on-primary shadow-sm"
                  : "border-border bg-surface text-text hover:border-primary/60 hover:bg-primary-soft/50 hover:text-link"
              )}
            >
              <Icon className="size-4.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
