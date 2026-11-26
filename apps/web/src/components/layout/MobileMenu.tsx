"use client";

import { useLocale, useTranslations } from "next-intl";
import { CategoryIcon } from "@/components/ui/category-icon";
import { ChevronDownIcon, WhatsAppIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/Sheet";
import { Link } from "@/i18n/navigation";
import { contactLinkProps } from "@/lib/contact";
import { localizedName } from "@/lib/localized-name";
import type { MenuCategory, StorefrontData } from "@/lib/storefront";
import { LocaleSwitch } from "./LocaleSwitch";
import { NAV_LINKS, categoryHref } from "./nav-links";
import { shopContacts } from "./shop-contacts";
import { ThemeToggle } from "./ThemeToggle";

type MenuNode = Omit<MenuCategory, "children"> & { availableCount?: number | null; children: MenuNode[] };

const ROW = "flex min-h-11 items-center gap-3 px-4 text-sm font-bold text-fg no-underline";

/** Phone drawer (`brief.md §4`): quick links, then the categories with their sub-categories, then WhatsApp, theme and language. */
export function MobileMenu({
  open,
  onClose,
  storefront,
  getCategoryHref = categoryHref,
  allProductsHref = "/products"
}: {
  open: boolean;
  onClose: () => void;
  storefront: StorefrontData;
  getCategoryHref?: (slug: string) => string;
  allProductsHref?: string;
}) {
  const t = useTranslations("header");
  const tc = useTranslations("common");
  const tf = useTranslations("footer");
  const locale = useLocale();
  const { whatsApp } = shopContacts(storefront);
  const nodes = storefront.categories as readonly MenuNode[];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      label={t("menuLabel")}
      title={t("menuLabel")}
      closeLabel={tc("close")}
      edge="start"
      fullHeight
      footer={
        <div className="flex flex-wrap items-center gap-2">
          {whatsApp ? (
            <a {...contactLinkProps(whatsApp)} className="inline-flex h-10 items-center gap-2 rounded-sm bg-whatsapp px-3 text-[13px] font-extrabold text-white no-underline">
              <WhatsAppIcon size={16} />
              {tf("platforms.WhatsApp")}
            </a>
          ) : null}
          <ThemeToggle />
          {storefront.englishEnabled ? <LocaleSwitch /> : null}
        </div>
      }
    >
      <nav
        aria-label={t("menuLabel")}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) onClose();
        }}
        className="flex flex-col pb-4"
      >
        <ul className="m-0 flex list-none flex-col border-b border-line p-0 py-1">
          {NAV_LINKS.map((link) => (
            <li key={link.key}>
              <Link href={link.href} className={`${ROW} ${link.emphasis ? "text-cyan-text" : ""}`}>
                {t(`nav.${link.key}`)}
              </Link>
            </li>
          ))}
        </ul>

        <b className="px-4 pb-1 pt-4 type-label font-bold">{t("allCategories")}</b>
        <ul className="m-0 flex list-none flex-col p-0">
          <li>
            <Link href={allProductsHref} className={ROW}>
              {tf("allProducts")}
            </Link>
          </li>
          {nodes.map((node) => (
            <li key={node.slug} className="border-t border-line">
              <details className="group">
                <summary className={`${ROW} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                  <span aria-hidden="true" className="text-blue-text">
                    <CategoryIcon slug={node.slug} icon={node.icon} size={18} />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{localizedName(node, locale)}</span>
                  <span aria-hidden="true" className="text-muted transition-transform duration-150 group-open:rotate-180">
                    <ChevronDownIcon size={16} />
                  </span>
                </summary>
                <ul className="m-0 flex list-none flex-col bg-panel-raised p-0 py-1">
                  <li>
                    <Link href={getCategoryHref(node.slug)} className={`${ROW} text-blue-text`}>
                      {t("mega.all", { name: localizedName(node, locale) })}
                    </Link>
                  </li>
                  {node.children.map((child) => (
                    <li key={child.slug}>
                      <Link href={getCategoryHref(child.slug)} className={`${ROW} ps-8 font-semibold`}>
                        {localizedName(child, locale)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      </nav>
    </Sheet>
  );
}
