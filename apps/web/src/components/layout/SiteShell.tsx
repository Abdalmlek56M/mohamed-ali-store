import type { ReactNode } from "react";
import { MiniCart } from "@/components/store/MiniCart";
import { CartProvider } from "@/features/cart/cart-context";
import { CategoryTreeProvider } from "@/features/catalog/category-tree-context";
import { loadStorefront } from "@/lib/storefront";
import { BackToTop } from "./BackToTop";
import { BottomTabBar } from "./BottomTabBar";
import { Footer } from "./Footer";
import { Header } from "./Header";

/**
 * Storefront shell (`brief.md §4`): full width. The header (top bar, main header, nav bar with the mega menu), the page and the
 * footer span the screen; pages place their content in the `shell` container (max 1600 px). Phone: bottom tab bar.
 * The mini cart drawer opens on add-to-cart.
 */
export async function SiteShell({ children }: { children: ReactNode }) {
  const storefront = await loadStorefront();
  const brandNames = Object.fromEntries(storefront.brands.map((brand) => [brand.id, brand.name]));

  return (
    <CartProvider>
      <div className="flex min-h-dvh flex-col">
        <Header storefront={storefront} />
        <main className="min-w-0 flex-1">
          <CategoryTreeProvider tree={storefront.categoryTree} brandNames={brandNames}>
            {children}
          </CategoryTreeProvider>
        </main>
        <Footer storefront={storefront} />
      </div>
      <BottomTabBar storefront={storefront} />
      <MiniCart />
      <BackToTop />
    </CartProvider>
  );
}
