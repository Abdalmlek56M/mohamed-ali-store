import type { ReactNode } from "react";
import { CartDrawer } from "@/features/cart/CartDrawer";
import { CartProvider } from "@/features/cart/cart-context";
import { CartToast } from "@/features/cart/CartToast";
import { CategoryTreeProvider } from "@/features/catalog/category-tree-context";
import { whatsAppNumber } from "@/lib/contact";
import { loadStorefront } from "@/lib/storefront";
import { BackToTop } from "./BackToTop";
import { BottomTabBar } from "./BottomTabBar";
import { FloatingContact } from "./FloatingContact";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { TopBar } from "./TopBar";

/** Storefront shell: slim optional announcement, sticky header, main content, footer, mobile bottom tab bar, cart drawer, and desktop-only contact button. */
export async function SiteShell({ children }: { children: ReactNode }) {
  const storefront = await loadStorefront();
  const floatingLinks = storefront.contactLinks.filter((link) => link.showInFloatingButton);

  return (
    <CartProvider>
      <TopBar storefront={storefront} />
      <Header storefront={storefront} />
      <main className="min-h-[60vh]">
        <CategoryTreeProvider tree={storefront.categoryTree} brandNames={Object.fromEntries(storefront.brands.map((brand) => [brand.id, brand.name]))}>
          {children}
        </CategoryTreeProvider>
      </main>
      <Footer storefront={storefront} />
      <BottomTabBar categories={storefront.categories} />
      <CartDrawer whatsAppNumber={whatsAppNumber(storefront.contactLinks)} freeShippingMinimum={storefront.checkout.freeShippingMinimum} />
      <CartToast />
      <FloatingContact links={floatingLinks} />
      <BackToTop />
    </CartProvider>
  );
}
