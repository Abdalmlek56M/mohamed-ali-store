/** Bundled official SVG brand logos in `public/images/brands/`. */
const BRAND_SVG_MAP: readonly [readonly string[], string][] = [
  [["asus", "rog", "tuf"], "/images/brands/asus.svg"],
  [["msi"], "/images/brands/msi.svg"],
  [["amd", "ryzen", "radeon"], "/images/brands/amd.svg"],
  [["intel", "core"], "/images/brands/intel.svg"],
  [["nvidia", "geforce", "rtx"], "/images/brands/nvidia.svg"],
  [["corsair"], "/images/brands/corsair.svg"],
  [["samsung"], "/images/brands/samsung.svg"],
  [["razer"], "/images/brands/razer.svg"],
  [["kingston", "fury"], "/images/brands/kingston.svg"],
  [["nzxt"], "/images/brands/nzxt.svg"],
  [["acer", "predator"], "/images/brands/acer.svg"],
  [["dell", "alienware"], "/images/brands/dell.svg"],
  [["hp", "omen", "hyperx"], "/images/brands/hp.svg"],
  [["lenovo", "legion"], "/images/brands/lenovo.svg"]
];

/** Curated flagship brand showcase with official SVGs for the 2-row scrollable Brands bar. */
export const SHOWCASE_BRANDS: readonly { id: string; name: string; slug: string; logoSrc: string }[] = [
  { id: "showcase-asus", name: "ASUS", slug: "asus", logoSrc: "/images/brands/asus.svg" },
  { id: "showcase-msi", name: "MSI", slug: "msi", logoSrc: "/images/brands/msi.svg" },
  { id: "showcase-amd", name: "AMD", slug: "amd", logoSrc: "/images/brands/amd.svg" },
  { id: "showcase-intel", name: "Intel", slug: "intel", logoSrc: "/images/brands/intel.svg" },
  { id: "showcase-nvidia", name: "NVIDIA", slug: "nvidia", logoSrc: "/images/brands/nvidia.svg" },
  { id: "showcase-corsair", name: "CORSAIR", slug: "corsair", logoSrc: "/images/brands/corsair.svg" },
  { id: "showcase-samsung", name: "SAMSUNG", slug: "samsung", logoSrc: "/images/brands/samsung.svg" },
  { id: "showcase-kingston", name: "Kingston", slug: "kingston", logoSrc: "/images/brands/kingston.svg" },
  { id: "showcase-razer", name: "Razer", slug: "razer", logoSrc: "/images/brands/razer.svg" },
  { id: "showcase-nzxt", name: "NZXT", slug: "nzxt", logoSrc: "/images/brands/nzxt.svg" },
  { id: "showcase-acer", name: "Acer", slug: "acer", logoSrc: "/images/brands/acer.svg" },
  { id: "showcase-dell", name: "Dell", slug: "dell", logoSrc: "/images/brands/dell.svg" },
  { id: "showcase-hp", name: "HP", slug: "hp", logoSrc: "/images/brands/hp.svg" },
  { id: "showcase-lenovo", name: "Lenovo", slug: "lenovo", logoSrc: "/images/brands/lenovo.svg" }
];

/** Returns an uploaded brand logo if present, else matches one of the bundled official brand SVGs. */
export function resolveBrandLogo(slug: string, name: string, uploadedUrl?: string): string | undefined {
  if (uploadedUrl) return uploadedUrl;
  const hay = `${slug} ${name}`.toLowerCase();
  return BRAND_SVG_MAP.find(([tokens]) => tokens.some((token) => hay.includes(token)))?.[1];
}
