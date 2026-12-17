/** Official SVG brand logos bundled in `public/images/brands/`. */
const BRAND_SVG_MAP: readonly [readonly string[], string][] = [
  [["asus", "tuf"], "/images/brands/asus.svg"],
  [["rog"], "/images/brands/republicofgamers.svg"],
  [["msi"], "/images/brands/msi.svg"],
  [["amd", "ryzen", "radeon"], "/images/brands/amd.svg"],
  [["intel", "core"], "/images/brands/intel.svg"],
  [["nvidia", "geforce", "rtx"], "/images/brands/nvidia.svg"],
  [["corsair"], "/images/brands/corsair.svg"],
  [["samsung"], "/images/brands/samsung.svg"],
  [["razer"], "/images/brands/razer.svg"],
  [["kingston", "fury"], "/images/brands/kingston.svg"],
  [["nzxt"], "/images/brands/nzxt.svg"],
  [["lg"], "/images/brands/lg.svg"],
  [["cooler-master", "cooler master"], "/images/brands/coolermaster.svg"],
  [["seagate"], "/images/brands/seagate.svg"],
  [["steelseries"], "/images/brands/steelseries.svg"],
  [["toshiba"], "/images/brands/toshiba.svg"],
  [["xiaomi"], "/images/brands/xiaomi.svg"],
  [["acer", "predator"], "/images/brands/acer.svg"],
  [["dell", "alienware"], "/images/brands/dell.svg"],
  [["hp", "omen"], "/images/brands/hp.svg"],
  [["lenovo", "legion"], "/images/brands/lenovo.svg"]
];

/** Demo-seeded placeholder logo prefix that produced colored rectangles in early seed runs. */
const DEMO_PLACEHOLDER_PREFIX = "brands/01a236ec";

/** Curated flagship brand showcase with official SVGs. */
export const SHOWCASE_BRANDS: readonly { id: string; name: string; slug: string; logoSrc: string }[] = [
  { id: "showcase-asus", name: "ASUS", slug: "asus", logoSrc: "/images/brands/asus.svg" },
  { id: "showcase-msi", name: "MSI", slug: "msi", logoSrc: "/images/brands/msi.svg" },
  { id: "showcase-amd", name: "AMD", slug: "amd", logoSrc: "/images/brands/amd.svg" },
  { id: "showcase-intel", name: "Intel", slug: "intel", logoSrc: "/images/brands/intel.svg" },
  { id: "showcase-nvidia", name: "NVIDIA", slug: "nvidia", logoSrc: "/images/brands/nvidia.svg" },
  { id: "showcase-corsair", name: "Corsair", slug: "corsair", logoSrc: "/images/brands/corsair.svg" },
  { id: "showcase-samsung", name: "Samsung", slug: "samsung", logoSrc: "/images/brands/samsung.svg" },
  { id: "showcase-kingston", name: "Kingston", slug: "kingston", logoSrc: "/images/brands/kingston.svg" },
  { id: "showcase-razer", name: "Razer", slug: "razer", logoSrc: "/images/brands/razer.svg" },
  { id: "showcase-nzxt", name: "NZXT", slug: "nzxt", logoSrc: "/images/brands/nzxt.svg" },
  { id: "showcase-lg", name: "LG", slug: "lg", logoSrc: "/images/brands/lg.svg" },
  { id: "showcase-coolermaster", name: "Cooler Master", slug: "cooler-master", logoSrc: "/images/brands/coolermaster.svg" },
  { id: "showcase-seagate", name: "Seagate", slug: "seagate", logoSrc: "/images/brands/seagate.svg" },
  { id: "showcase-steelseries", name: "SteelSeries", slug: "steelseries", logoSrc: "/images/brands/steelseries.svg" }
];

/**
 * Resolves a crisp official brand logo:
 * 1. If a real custom logo was uploaded by the owner (not an old seeded placeholder), use it.
 * 2. Otherwise match one of our 21 bundled official brand SVGs.
 * 3. Otherwise return `undefined` (BrandTile renders a clean uniform typographic wordmark).
 */
export function resolveBrandLogo(slug: string, name: string, storageKey?: string | null, uploadedUrl?: string): string | undefined {
  const isDemoPlaceholder = Boolean(storageKey && storageKey.startsWith(DEMO_PLACEHOLDER_PREFIX));
  if (uploadedUrl && !isDemoPlaceholder) return uploadedUrl;
  const hay = `${slug} ${name}`.toLowerCase();
  return BRAND_SVG_MAP.find(([tokens]) => tokens.some((token) => hay.includes(token)))?.[1];
}
