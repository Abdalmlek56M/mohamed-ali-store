"use client";

import { Headset, Store, Truck, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { BannerSlider } from "@/components/ds/BannerSlider";
import { BrandTile } from "@/components/ds/BrandTile";
import { Button } from "@/components/ds/Button";
import { CartLine } from "@/components/ds/CartLine";
import { CategoryTile } from "@/components/ds/CategoryTile";
import { DealCard } from "@/components/ds/DealCard";
import { FeatureItem } from "@/components/ds/FeatureItem";
import { OrderSummary } from "@/components/ds/OrderSummary";
import { ProductCard } from "@/components/ds/ProductCard";
import { ProductRail } from "@/components/ds/ProductRail";
import { PromoBanner } from "@/components/ds/PromoBanner";
import { RangeTile } from "@/components/ds/RangeTile";
import { demoBanners, demoCategories, DEMO_CART, DEMO_DEALS, DEMO_PRODUCTS, LONG_NAME_PRODUCT } from "./demo-data";
import { KitBlock, KitCell, KitSection } from "./KitSection";

const GRID = "grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4";
const BRANDS = ["AMD", "NVIDIA", "Intel", "MSI", "ASUS", "Corsair"];
const GPU_PHOTO = "/kit-demo/gpu-rx7900xt.jpg";
const BUILD_PHOTO = "/kit-demo/pc-gaming.jpg";
const PSU_PHOTO = "/kit-demo/psu-modular.jpg";

export function KitCommerce() {
  const t = useTranslations("kit");
  const [wishlist, setWishlist] = useState<string[]>(["p4"]);
  const [cart, setCart] = useState(DEMO_CART);
  const categories = demoCategories(t);
  const banners = demoBanners(t);
  const toggleWishlist = (id: string) => setWishlist((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  const subtotal = cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const products = DEMO_PRODUCTS;

  return (
    <KitSection id="commerce" title={t("section.commerce")}>
      <KitBlock title="ProductCard · grid" note={t("d.cardNote")}>
        <div className={GRID}>
          {products.slice(0, 5).map((product) => (
            <KitCell key={product.id} caption={product.stock === "out" ? t("d.soldOutCard") : product.stock === "low" ? t("d.lowCard") : product.previousPrice ? t("d.discountCard") : t("state.default")}>
              <ProductCard product={product} wishlisted={wishlist.includes(product.id)} onToggleWishlist={toggleWishlist} onAddToCart={() => undefined} onNotify={() => undefined} />
            </KitCell>
          ))}
          <KitCell caption={t("s.longName")}>
            <ProductCard product={LONG_NAME_PRODUCT} onToggleWishlist={toggleWishlist} wishlisted={wishlist.includes(LONG_NAME_PRODUCT.id)} onAddToCart={() => undefined} />
          </KitCell>
          {products.slice(5, 6).map((product) => (
            <KitCell key={product.id} caption={t("d.noWishlist")}>
              <ProductCard product={product} onAddToCart={() => undefined} />
            </KitCell>
          ))}
        </div>
      </KitBlock>

      <KitBlock title="ProductCard · list · compact">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="flex flex-col gap-3">
            {[products.filter((p) => p.stock !== "out")[0], products.filter((p) => p.stock === "out")[0]].map((product) =>
              product ? <ProductCard key={product.id} variant="list" product={product} onToggleWishlist={toggleWishlist} wishlisted={wishlist.includes(product.id)} onAddToCart={() => undefined} onNotify={() => undefined} /> : null
            )}
          </div>
          <div className="flex flex-col gap-3">
            {products.slice(3, 7).map((product) => (
              <ProductCard key={product.id} variant="compact" product={product} />
            ))}
          </div>
        </div>
      </KitBlock>

      <KitBlock title="SectionHeader · ProductRail">
        <ProductRail
          title={t("d.cat.gpu")}
          href="/"
          items={products.map((product) => (
            <ProductCard key={product.id} product={product} onAddToCart={() => undefined} onNotify={() => undefined} onToggleWishlist={toggleWishlist} wishlisted={wishlist.includes(product.id)} sizes="224px" />
          ))}
        />
      </KitBlock>

      <KitBlock title="CategoryTile · BrandTile">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {categories.map((category, index) =>
            category.icon ? (
              <li key={category.id}>
                <CategoryTile name={category.label} href={category.href} icon={category.icon} count={[48, 32, 21, 40, 56, 18, 14, 9][index]} />
              </li>
            ) : null
          )}
        </ul>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {BRANDS.map((brand) => (
            <li key={brand}>
              <BrandTile name={brand} href="/" />
            </li>
          ))}
        </ul>
      </KitBlock>

      <KitBlock title="BannerSlider" note={t("d.sliderNote")}>
        <BannerSlider slides={banners} label={t("d.banner.label")} />
      </KitBlock>

      <KitBlock title="PromoBanner" note="sm · md · lg">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <PromoBanner size="sm" tone="navy" title={t("d.banner.buildsTitle")} ctaLabel={t("d.banner.buildsCta")} href="/" imageSrc={BUILD_PHOTO} />
          <PromoBanner size="sm" tone="light" title={t("d.banner.sellTitle")} ctaLabel={t("d.banner.sellCta")} href="/" imageSrc={PSU_PHOTO} />
          <PromoBanner size="md" tone="brand" title={t("d.banner.buildTitle")} text={t("d.banner.buildText")} ctaLabel={t("d.banner.buildCta")} href="/" imageSrc={BUILD_PHOTO} />
          <PromoBanner size="md" tone="light" title={t("d.banner.gpuTitle")} text={t("d.banner.gpuText")} ctaLabel={t("d.banner.gpuCta")} href="/" imageSrc={GPU_PHOTO} />
        </div>
        <PromoBanner size="lg" tone="navy" title={t("d.banner.gpuTitle")} text={t("d.banner.gpuText")} ctaLabel={t("d.banner.gpuCta")} href="/" imageSrc={GPU_PHOTO} />
      </KitBlock>

      <KitBlock title="PromoBanner · no photo" note={t("d.noImageNote")}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <PromoBanner size="sm" tone="brand" icon="builder" title={t("d.banner.buildTitle")} ctaLabel={t("d.banner.buildCta")} href="/" />
          <PromoBanner size="sm" tone="light" icon="builds" title={t("d.banner.buildsTitle")} ctaLabel={t("d.banner.buildsCta")} href="/" />
          <PromoBanner size="md" tone="navy" icon="offers" title={t("d.banner.gpuTitle")} text={t("d.banner.gpuText")} ctaLabel={t("d.banner.gpuCta")} href="/" />
          <PromoBanner size="md" tone="light" icon="shop" title={t("d.banner.sellTitle")} text={t("d.banner.sellText")} ctaLabel={t("d.banner.sellCta")} href="/" />
        </div>
      </KitBlock>

      <KitBlock title="RangeTile">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <RangeTile label={t("d.rangeUnder")} caption={t("d.rangeCaption")} href="/" icon={Wallet} />
          <RangeTile label={t("d.rangeMid")} caption={t("d.rangeCaption")} href="/" icon={Wallet} />
        </div>
      </KitBlock>

      <KitBlock title="FeatureItem">
        <div className="grid grid-cols-1 gap-4 rounded-md border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
          <FeatureItem icon={Truck} title={t("d.feature.deliveryTitle")} text={t("d.feature.deliveryText")} />
          <FeatureItem icon={Store} title={t("d.feature.pickupTitle")} text={t("d.feature.pickupText")} />
          <FeatureItem icon={Headset} title={t("d.feature.supportTitle")} text={t("d.feature.supportText")} />
          <FeatureItem icon={Wallet} title={t("d.feature.payTitle")} text={t("d.feature.payText")} />
        </div>
        <div className="mt-4 flex max-w-sm flex-col gap-3 rounded-md border border-border bg-surface p-4">
          <FeatureItem size="sm" icon={Truck} title={t("d.feature.deliveryTitle")} text={t("d.feature.deliveryText")} />
          <FeatureItem size="sm" icon={Store} title={t("d.feature.pickupTitle")} text={t("d.feature.pickupText")} />
        </div>
      </KitBlock>

      <KitBlock title="CartLine · OrderSummary" note={t("d.cartNote")}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="divide-y divide-border rounded-md border border-border bg-surface px-4 lg:col-span-2">
            {cart.map((line) => (
              <CartLine
                key={line.id}
                line={line}
                onQuantityChange={(id, quantity) => setCart((current) => current.map((item) => (item.id === id ? { ...item, quantity } : item)))}
                onRemove={(id) => setCart((current) => current.filter((item) => item.id !== id))}
              />
            ))}
            {cart.length === 0 ? (
              <div className="flex items-center justify-between py-4">
                <p className="text-body text-text-2">{t("s.emptyTitle")}</p>
                <Button variant="outline" size="sm" onClick={() => setCart(DEMO_CART)}>
                  {t("d.restore")}
                </Button>
              </div>
            ) : null}
          </div>
          <OrderSummary
            itemCount={cart.reduce((sum, line) => sum + line.quantity, 0)}
            subtotal={subtotal}
            shipping={null}
            total={subtotal}
            action={<Button size="lg" fullWidth disabled={cart.length === 0}>{t("d.checkout")}</Button>}
            note={t("d.summaryNote")}
          />
        </div>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <KitCell caption={`${t("d.shippingFree")} · ${t("d.withDiscount")}`}>
            <OrderSummary itemCount={3} subtotal={20550} shipping={0} discount={1000} total={19550} action={<Button size="lg" fullWidth>{t("d.checkout")}</Button>} />
          </KitCell>
          <KitCell caption={t("d.withShipping")}>
            <OrderSummary itemCount={1} subtotal={4800} shipping={60} total={4860} action={<Button size="lg" fullWidth>{t("d.checkout")}</Button>} />
          </KitCell>
          <KitCell caption={t("d.orderLine")}>
            <div className="rounded-md border border-border bg-surface px-4">
              <CartLine readOnly line={{ id: "order-line", name: LONG_NAME_PRODUCT.name, unitPrice: 4800, quantity: 2 }} />
            </div>
          </KitCell>
        </div>
      </KitBlock>

      <KitBlock title="DealCard">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {DEMO_DEALS.map((deal) => (
            <DealCard key={deal.id} deal={deal} />
          ))}
        </div>
      </KitBlock>
    </KitSection>
  );
}
