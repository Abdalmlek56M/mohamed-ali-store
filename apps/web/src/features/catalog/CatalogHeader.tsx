import { BadgeCheck, Layers, Package, Tag } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/ds/Breadcrumbs";
import { cx, ICON_STROKE, PAGE_ICON, PAGE_SURFACE } from "@/components/ds/variants";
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

/** Grounded catalog header: breadcrumbs, title + premium result count pill, and a sleek segmented All / New / Used control. */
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
      <div className={cx(PAGE_SURFACE, "grid grid-cols-1 items-center gap-4 p-4 lg:grid-cols-[1fr_auto_1fr] lg:px-6 lg:py-5")}>
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <span className={PAGE_ICON}><Layers size={24} aria-hidden /></span>
          <h1 className="min-w-0 flex-1 font-display text-h2 font-bold text-text [overflow-wrap:anywhere] md:text-h1">{title}</h1>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-primary-soft via-primary-soft/80 to-surface-2 px-3.5 py-1 text-small font-semibold text-link shadow-2xs ring-1 ring-link/15 lg:hidden">
            <Package className="size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span className="font-price font-bold tabular-nums">{total}</span>
            <span>{t("products", { count: total })}</span>
          </span>
        </div>

        <nav
          aria-label={t("filters.condition")}
          className="inline-flex w-full items-center justify-center gap-1 justify-self-center rounded-2xl bg-surface-2 p-1.5 shadow-inner sm:w-auto"
        >
          {conditionTabs.map(({ value, label, icon: Icon }) => {
            const active = (state.condition ?? null) === value;
            return (
              <Link
                key={value ?? "all"}
                href={catalogHref(state, { condition: value, page: 1 })}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-small font-semibold transition-[background-color,color,box-shadow,transform] duration-200 ease-standard active:scale-[0.98] sm:flex-none",
                  active
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-text-2 hover:bg-surface hover:text-link"
                )}
              >
                <Icon className="size-4 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center justify-end lg:flex">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-primary-soft via-primary-soft/80 to-surface-2 px-3.5 py-1.5 text-small font-semibold text-link shadow-2xs ring-1 ring-link/15">
            <Package className="size-3.5 shrink-0" strokeWidth={ICON_STROKE} aria-hidden="true" />
            <span className="font-price font-bold tabular-nums">{total}</span>
            <span>{t("products", { count: total })}</span>
          </span>
        </div>
      </div>
    </header>
  );
}
