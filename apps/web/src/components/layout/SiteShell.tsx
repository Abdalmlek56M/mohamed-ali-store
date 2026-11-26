import type { ReactNode } from "react";
import { AddedToCartBar } from "@/components/store/AddedToCartBar";
import { CartProvider } from "@/features/cart/cart-context";
import { CategoryTreeProvider } from "@/features/catalog/category-tree-context";
import { loadStorefront } from "@/lib/storefront";
import { BackToTop } from "./BackToTop";
import { BottomTabBar } from "./BottomTabBar";
import { CategoryRail } from "./CategoryRail";
import { Footer } from "./Footer";
import { Header } from "./Header";

/**
 * Storefront Counter Shell (`brief.md §4 & §8`):
 * - One-line Header (shrinks to search on phone scroll)
 * - Fixed start-side `CategoryRail` on desktop >= 1024px
 * - Main page content + compact single-strip `Footer`
 * - Mobile `BottomTabBar` + short `AddedToCartBar` (no TopBar, no Mega Menu, no CartDrawer, no FloatingContact).
 */
export async function SiteShell({ children }: { children: ReactNode }) {
  const storefront = await loadStorefront();
  const brandNames = Object.fromEntries(storefront.brands.map((brand) => [brand.id, brand.name]));

  return (
    <CartProvider>
      <Header storefront={storefront} />
      <div className="mx-auto flex min-h-[calc(100dvh-3.5rem)] w-full max-w-[1600px]">
        <CategoryRail categories={storefront.categories} />
        <div className="flex min-w-0 flex-1 flex-col">
          <main className="min-w-0 flex-1">
            <CategoryTreeProvider tree={storefront.categoryTree} brandNames={brandNames}>
              {children}
            </CategoryTreeProvider>
          </main>
          <Footer storefront={storefront} />
        </div>
      </div>
      <BottomTabBar categories={storefront.categories} />
      <AddedToCartBar />
      <BackToTop />
    </CartProvider>
  );
}
