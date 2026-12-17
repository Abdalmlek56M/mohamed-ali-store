import { categoryIconKey, type CategoryIconKey } from "../../lib/category-icon-rules.ts";

/** Official flagship transparent hardware PNGs (GIGABYTE / AORUS / AMD / G.SKILL) bundled in `public/images/categories/`. */
const STUDIO_CATEGORY_IMAGES: Partial<Record<CategoryIconKey, string>> = {
  gpu: "/images/categories/gpu.png",
  cpu: "/images/categories/cpu.png",
  motherboard: "/images/categories/motherboard.png",
  ram: "/images/categories/ram.png",
  storage: "/images/categories/storage.png",
  case: "/images/categories/case.png",
  monitor: "/images/categories/monitor.png",
  cooling: "/images/categories/cooling.png",
  power: "/images/categories/power.png"
};

/** Picks the crisp transparent official flagship hardware visual for known categories, else falls back to a real product thumbnail. */
export function categoryShowcaseImage(slug: string, pickedIcon?: string | null, fallbackProductImage?: string): string | undefined {
  const key = categoryIconKey(slug, pickedIcon);
  return STUDIO_CATEGORY_IMAGES[key] ?? fallbackProductImage;
}
