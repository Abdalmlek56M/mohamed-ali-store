import { categoryIconKey, type CategoryIconKey } from "../../lib/category-icon-rules.ts";

/** Official flagship transparent hardware PNGs (GIGABYTE / AORUS / AMD / G.SKILL / CORSAIR) bundled in `public/images/categories/`. */
const STUDIO_CATEGORY_IMAGES: Partial<Record<CategoryIconKey, string>> = {
  gpu: "/images/categories/gpu-v2.png",
  cpu: "/images/categories/cpu-v2.png",
  motherboard: "/images/categories/motherboard-v2.png",
  ram: "/images/categories/ram-v2.png",
  storage: "/images/categories/storage-v2.png",
  case: "/images/categories/case-v3.png",
  monitor: "/images/categories/monitor-v2.png",
  cooling: "/images/categories/cooling-v2.png",
  power: "/images/categories/power-v2.png",
  headset: "/images/categories/accessories-v2.png",
  accessories: "/images/categories/accessories-v2.png"
};

/** Picks the crisp transparent official flagship hardware visual for known categories, else falls back to a real product thumbnail. */
export function categoryShowcaseImage(slug: string, pickedIcon?: string | null, fallbackProductImage?: string): string | undefined {
  const key = categoryIconKey(slug, pickedIcon);
  return STUDIO_CATEGORY_IMAGES[key] ?? fallbackProductImage;
}
