import { CircuitBoard, Cpu, Fan, HardDrive, MemoryStick, Monitor, PcCase, Zap } from "lucide-react";
import type { useTranslations } from "next-intl";
import type { NavCategory, NavLinkItem } from "@/components/ds/bar-types";
import type { BannerSlide } from "@/components/ds/BannerSlider";
import type { CartLineData } from "@/components/ds/CartLine";
import type { DealCardData } from "@/components/ds/DealCard";
import type { FooterColumn, FooterContact } from "@/components/ds/Footer";
import type { ProductCardData } from "@/components/ds/ProductCard";
import type { SocialLink } from "@/components/ds/SocialIcon";

/** Kit-only demo data. Photos live in `public/kit-demo` (local, not committed). */
export type KitT = ReturnType<typeof useTranslations<"kit">>;

const photo = (file: string) => `/kit-demo/${file}`;

export const DEMO_PRODUCTS: ProductCardData[] = [
  { id: "p1", name: "MSI GeForce RTX 3070 Ventus 3X OC", href: "/", imageSrc: photo("gpu-rtx3070-msi.jpg"), brand: "MSI", spec: "8 GB GDDR6 · 256-bit", price: 18900, previousPrice: 21900, condition: "used", stock: "in" },
  { id: "p2", name: "XFX Radeon RX 6750 XT", href: "/", imageSrc: photo("gpu-rx6750xt-xfx.jpg"), brand: "XFX", spec: "12 GB GDDR6 · 192-bit", price: 16500, condition: "new", stock: "low", stockCount: 2 },
  { id: "p3", name: "Sapphire Radeon RX 560 4GB", href: "/", imageSrc: photo("gpu-rx560-sapphire.png"), brand: "Sapphire", spec: "4 GB GDDR5 · 128-bit", price: 2400, condition: "used", stock: "out" },
  { id: "p4", name: "AMD Ryzen 9 7900X", href: "/", imageSrc: photo("cpu-ryzen9-7900x.jpg"), brand: "AMD", spec: "12 cores · 24 threads · AM5", price: 17250, condition: "new", stock: "in" },
  { id: "p5", name: "Corsair Vengeance LPX 16GB DDR4", href: "/", imageSrc: photo("ram-corsair-ddr4.jpg"), brand: "Corsair", spec: "2 x 8 GB · 3200 MHz", price: 1650, previousPrice: 1900, condition: "new", stock: "in" },
  { id: "p6", name: "Samsung 980 Pro 1TB NVMe SSD", href: "/", imageSrc: photo("ssd-samsung-980pro.jpg"), brand: "Samsung", spec: "PCIe 4.0 · 7000 MB/s", price: 4800, condition: "new", stock: "request" },
  { id: "p7", name: "ASUS Prime B450M-A Motherboard", href: "/", imageSrc: photo("mb-asus-b450.jpg"), brand: "ASUS", spec: "AM4 · Micro-ATX · DDR4", price: 2950, condition: "used", stock: "in" },
  { id: "p8", name: "Noctua NH-D15 CPU Cooler", href: "/", imageSrc: photo("cooler-nh-d15.jpg"), brand: "Noctua", spec: "Dual tower · 140 mm fans", price: 4300, condition: "new", stock: "in" }
];

/** Long name and no photo-friendly spec: the stress case for the card. */
export const LONG_NAME_PRODUCT: ProductCardData = {
  id: "p9",
  name: "Gigabyte GeForce RTX 3090 Eagle OC 24G GDDR6X Triple Fan Graphics Card",
  href: "/",
  imageSrc: photo("gpu-rtx3090-gigabyte.jpg"),
  brand: "Gigabyte",
  spec: "24 GB GDDR6X · 384-bit · PCIe 4.0 x16 · 3 x DisplayPort 1.4a",
  price: 41500,
  condition: "used",
  stock: "in"
};

export const DEMO_DEALS: DealCardData[] = [
  { id: "d1", title: "Ryzen 5 Starter Bundle", href: "/", imageSrc: photo("pc-gaming.jpg"), parts: ["AMD Ryzen 5 5600", "ASUS Prime B450M-A", "Corsair LPX 16GB DDR4", "Samsung 980 NVMe 500GB"], price: 14900, previousPrice: 16350 },
  { id: "d2", title: "Ryzen 9 Creator Bundle", href: "/", imageSrc: photo("pc-interior.jpg"), parts: ["AMD Ryzen 9 7900X", "Noctua NH-D15", "Samsung 980 Pro 1TB"], price: 24900, previousPrice: 26350 }
];

export const DEMO_CART: CartLineData[] = [
  { id: "c1", name: "AMD Ryzen 9 7900X", href: "/", imageSrc: photo("cpu-ryzen9-7900x.jpg"), spec: "12 cores · AM5", unitPrice: 17250, quantity: 1, maxQuantity: 3 },
  { id: "c2", name: "Corsair Vengeance LPX 16GB DDR4", href: "/", imageSrc: photo("ram-corsair-ddr4.jpg"), spec: "2 x 8 GB · 3200 MHz", unitPrice: 1650, quantity: 2, maxQuantity: 5 }
];

export const DEMO_SOCIAL: SocialLink[] = [
  { kind: "facebook", href: "https://www.facebook.com/", label: "Facebook" },
  { kind: "instagram", href: "https://www.instagram.com/", label: "Instagram" },
  { kind: "whatsapp", href: "https://wa.me/", label: "WhatsApp" }
];

export function demoCategories(t: KitT): NavCategory[] {
  const sub = (labels: (keyof typeof SUB)[]) => labels.map((key) => ({ label: t(SUB[key]), href: "/" }));
  return [
    { id: "gpu", label: t("d.cat.gpu"), href: "/", icon: Monitor, children: sub(["nvidia", "amd", "newItems", "usedItems"]) },
    { id: "cpu", label: t("d.cat.cpu"), href: "/", icon: Cpu, children: sub(["amd", "intel", "newItems", "usedItems"]) },
    { id: "mb", label: t("d.cat.mb"), href: "/", icon: CircuitBoard, children: sub(["amd", "intel", "newItems", "usedItems"]) },
    { id: "ram", label: t("d.cat.ram"), href: "/", icon: MemoryStick, children: sub(["ddr4", "ddr5", "newItems", "usedItems"]) },
    { id: "ssd", label: t("d.cat.ssd"), href: "/", icon: HardDrive, children: sub(["nvme", "sata", "newItems", "usedItems"]) },
    { id: "psu", label: t("d.cat.psu"), href: "/", icon: Zap, children: sub(["newItems", "usedItems"]) },
    { id: "cooling", label: t("d.cat.cooling"), href: "/", icon: Fan, children: sub(["newItems", "usedItems"]) },
    { id: "builds", label: t("d.cat.builds"), href: "/", icon: PcCase }
  ];
}

const SUB = {
  nvidia: "d.sub.nvidia",
  amd: "d.sub.amd",
  intel: "d.sub.intel",
  ddr4: "d.sub.ddr4",
  ddr5: "d.sub.ddr5",
  nvme: "d.sub.nvme",
  sata: "d.sub.sata",
  newItems: "d.sub.new",
  usedItems: "d.sub.used"
} as const;

export function demoNavLinks(t: KitT): NavLinkItem[] {
  return [
    { label: t("d.links.offers"), href: "/", active: true },
    { label: t("d.links.bundles"), href: "/" },
    { label: t("d.links.builds"), href: "/" },
    { label: t("d.links.builder"), href: "/" },
    { label: t("d.links.used"), href: "/" },
    { label: t("d.links.sell"), href: "/" }
  ];
}

export function demoBanners(t: KitT): BannerSlide[] {
  return [
    { id: "b1", title: t("d.banner.gpuTitle"), text: t("d.banner.gpuText"), ctaLabel: t("d.banner.gpuCta"), href: "/", imageSrc: photo("gpu-rx7900xt.jpg"), tone: "navy" },
    { id: "b2", title: t("d.banner.buildTitle"), text: t("d.banner.buildText"), ctaLabel: t("d.banner.buildCta"), href: "/", imageSrc: photo("pc-gaming.jpg"), tone: "brand" },
    { id: "b3", title: t("d.banner.sellTitle"), text: t("d.banner.sellText"), ctaLabel: t("d.banner.sellCta"), href: "/", imageSrc: photo("psu-modular.jpg"), tone: "navy" }
  ];
}

export function demoFooterColumns(t: KitT): FooterColumn[] {
  const column = (title: "shop" | "service" | "policies" | "account", links: string[]): FooterColumn => ({
    title: t(`d.footer.${title}`),
    links: links.map((label) => ({ label, href: "/" }))
  });
  return [
    column("shop", [t("d.links.offers"), t("d.links.bundles"), t("d.links.builder")]),
    column("service", [t("d.footer.track"), t("d.footer.contact"), t("d.footer.faq")]),
    column("policies", [t("d.footer.shipping"), t("d.footer.returns"), t("d.footer.privacy")]),
    column("account", [t("d.footer.signIn"), t("d.footer.orders"), t("s.wishlist")])
  ];
}

export function demoFooterContacts(t: KitT): FooterContact[] {
  return [
    { kind: "address", label: t("d.address") },
    { kind: "phone", label: "+20 100 000 0000", href: "tel:+201000000000" },
    { kind: "email", label: "hello@example.com", href: "mailto:hello@example.com" },
    { kind: "hours", label: t("d.hours") }
  ];
}
