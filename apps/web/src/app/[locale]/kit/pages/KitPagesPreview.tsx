"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { BackToTop } from "@/components/layout/BackToTop";
import { BottomTabBar } from "@/components/layout/BottomTabBar";
import { CategoryRail } from "@/components/layout/CategoryRail";
import { Header } from "@/components/layout/Header";
import { LocaleSwitch } from "@/components/layout/LocaleSwitch";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { AddedToCartBar } from "@/components/store/AddedToCartBar";
import { CartProvider } from "@/features/cart/cart-context";
import { Link } from "@/i18n/navigation";
import type { StorefrontData } from "@/lib/storefront";
import { CatalogDesign } from "./CatalogDesign";
import { DEMO_ITEMS } from "./demo-data";
import { HomeDesign } from "./HomeDesign";
import { ProductDesign } from "./ProductDesign";

export interface KitPagesPreviewProps {
  storefront: StorefrontData & { mapUrl: string };
  footer: ReactNode;
}

const DEFAULT_IN_STOCK_SLUG = "msi-rtx-4060-ventus-2x";
const DEFAULT_SOLD_OUT_SLUG = "xfx-rx-6750-xt-qick";

function buildCatalogHref(params?: { category?: string; brand?: string; min?: number | null; max?: number | null }) {
  const sp = new URLSearchParams();
  sp.set("screen", "catalog");
  if (params?.category) sp.set("category", params.category);
  if (params?.brand) sp.set("brand", params.brand);
  if (params?.min !== undefined && params.min !== null) sp.set("min", String(params.min));
  if (params?.max !== undefined && params.max !== null) sp.set("max", String(params.max));
  return `/kit/pages?${sp.toString()}`;
}

function buildProductHref(slug: string) {
  return `/kit/pages?screen=product&item=${encodeURIComponent(slug)}`;
}

function PreviewShell({ storefront, footer }: KitPagesPreviewProps) {
  const t = useTranslations("kitPages.bar");
  const searchParams = useSearchParams();

  const screenParam = searchParams.get("screen") ?? "home";
  const categoryParam = searchParams.get("category");
  const brandParam = searchParams.get("brand");
  const minParam = searchParams.get("min");
  const maxParam = searchParams.get("max");
  const itemSlugParam = searchParams.get("item");

  const activeItem =
    DEMO_ITEMS.find((item) => item.slug === itemSlugParam) ?? DEMO_ITEMS[0]!;

  const isHome = screenParam === "home";
  const isCatalog = screenParam === "catalog";
  const isProductSoldOut = screenParam === "product" && Boolean(activeItem.soldOut);
  const isProductAvailable = screenParam === "product" && !activeItem.soldOut;

  const catalogStateKey = `${categoryParam ?? ""}|${brandParam ?? ""}|${minParam ?? ""}|${maxParam ?? ""}`;

  const tabClass = (active: boolean) =>
    `inline-flex h-8 shrink-0 items-center rounded-sm px-2.5 text-xs font-extrabold no-underline transition-colors duration-150 ${
      active
        ? "bg-blue text-on-blue"
        : "border border-line-strong bg-panel text-muted hover:border-blue hover:text-fg"
    }`;

  return (
    <div className="min-h-dvh bg-canvas text-fg">
      {/* Slim owner-approval screen switcher bar */}
      <div className="border-b border-line bg-canvas px-3 py-1.5">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2">
          <nav aria-label={t("label")} className="flex min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
            <span className="hidden shrink-0 pe-1 text-[11px] font-bold text-muted sm:inline">{t("label")}</span>
            <Link href="/kit/pages?screen=home" className={tabClass(isHome)}>
              {t("home")}
            </Link>
            <Link href="/kit/pages?screen=catalog&category=gpus" className={tabClass(isCatalog)}>
              {t("catalog")}
            </Link>
            <Link href={buildProductHref(DEFAULT_IN_STOCK_SLUG)} className={tabClass(isProductAvailable)}>
              {t("product")}
            </Link>
            <Link href={buildProductHref(DEFAULT_SOLD_OUT_SLUG)} className={tabClass(isProductSoldOut)}>
              {t("productSoldOut")}
            </Link>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/kit"
              className="hidden h-8 items-center rounded-sm px-2 text-xs font-bold text-muted decoration-2 underline-offset-4 hover:text-fg hover:underline md:inline-flex"
            >
              {t("elementsLink")}
            </Link>
            <ThemeToggle />
            <LocaleSwitch preserveQuery={searchParams.toString()} />
          </div>
        </div>
      </div>

      {/* Real Storefront Counter Shell */}
      <Header storefront={storefront} />

      <div className="mx-auto flex min-h-[calc(100dvh-3.5rem)] w-full max-w-[1600px]">
        <CategoryRail
          categories={storefront.categories}
          allProductsHref={buildCatalogHref()}
          getCategoryHref={(slug) => buildCatalogHref({ category: slug })}
          activeSlugOverride={isCatalog ? (categoryParam ?? "") : null}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <main className="min-w-0 flex-1">
            {isCatalog ? (
              <CatalogDesign
                key={catalogStateKey}
                initialFilters={{
                  category: categoryParam,
                  brand: brandParam,
                  min: minParam ? Number(minParam) : null,
                  max: maxParam ? Number(maxParam) : null
                }}
                homeHref="/kit/pages?screen=home"
                productHref={buildProductHref}
              />
            ) : screenParam === "product" ? (
              <ProductDesign
                key={activeItem.slug}
                item={activeItem}
                homeHref="/kit/pages?screen=home"
                catalogHref={(cat) => buildCatalogHref({ category: cat })}
                productHref={buildProductHref}
              />
            ) : (
              <HomeDesign
                productHref={buildProductHref}
                catalogHref={buildCatalogHref}
                storeAddress={storefront.pickupAddress ?? ""}
                storeHours={storefront.whatsAppHours ?? ""}
                mapUrl={storefront.mapUrl}
              />
            )}
          </main>
          {footer}
        </div>
      </div>

      <BottomTabBar categories={storefront.categories} />
      <AddedToCartBar />
      <BackToTop />
    </div>
  );
}

export function KitPagesPreview(props: KitPagesPreviewProps) {
  return (
    <CartProvider>
      <PreviewShell {...props} />
    </CartProvider>
  );
}
