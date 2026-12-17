/** Official SVG brand logos bundled in `public/images/brands/` covering 100% of catalog brands. */
const BRAND_SVG_MAP: readonly [readonly string[], string][] = [
  [["adata", "xpg"], "/images/brands/adata.svg"],
  [["amd", "ryzen", "radeon"], "/images/brands/amd.svg"],
  [["aoc"], "/images/brands/aoc.svg"],
  [["asrock"], "/images/brands/asrock.svg"],
  [["asus", "tuf"], "/images/brands/asus.svg"],
  [["rog"], "/images/brands/republicofgamers.svg"],
  [["antec"], "/images/brands/antec.svg"],
  [["arctic"], "/images/brands/arctic.svg"],
  [["be-quiet", "be quiet"], "/images/brands/be-quiet.svg"],
  [["benq", "zowie"], "/images/brands/benq.svg"],
  [["cooler-master", "cooler master"], "/images/brands/coolermaster.svg"],
  [["corsair"], "/images/brands/corsair.svg"],
  [["crucial"], "/images/brands/crucial.svg"],
  [["deepcool"], "/images/brands/deepcool.svg"],
  [["dell", "alienware"], "/images/brands/dell.svg"],
  [["evga"], "/images/brands/evga.svg"],
  [["fractal-design", "fractal design", "fractal"], "/images/brands/fractal-design.svg"],
  [["g-skill", "g.skill", "gskill"], "/images/brands/g-skill.svg"],
  [["gainward"], "/images/brands/gainward.svg"],
  [["gigabyte", "aorus"], "/images/brands/gigabyte.svg"],
  [["hyperx"], "/images/brands/hyperx.svg"],
  [["inno3d"], "/images/brands/inno3d.svg"],
  [["intel", "core"], "/images/brands/intel.svg"],
  [["kingston", "fury"], "/images/brands/kingston.svg"],
  [["lg"], "/images/brands/lg.svg"],
  [["lexar"], "/images/brands/lexar.svg"],
  [["lian-li", "lian li"], "/images/brands/lian-li.svg"],
  [["logitech"], "/images/brands/logitech.svg"],
  [["msi"], "/images/brands/msi.svg"],
  [["nvidia", "geforce", "rtx"], "/images/brands/nvidia.svg"],
  [["nzxt"], "/images/brands/nzxt.svg"],
  [["noctua"], "/images/brands/noctua.svg"],
  [["pny"], "/images/brands/pny.svg"],
  [["palit"], "/images/brands/palit.svg"],
  [["powercolor"], "/images/brands/powercolor.svg"],
  [["razer"], "/images/brands/razer.svg"],
  [["redragon"], "/images/brands/redragon.svg"],
  [["samsung"], "/images/brands/samsung.svg"],
  [["sapphire"], "/images/brands/sapphire.svg"],
  [["seagate"], "/images/brands/seagate.svg"],
  [["seasonic"], "/images/brands/seasonic.svg"],
  [["steelseries"], "/images/brands/steelseries.svg"],
  [["teamgroup", "team group", "t-force"], "/images/brands/teamgroup.svg"],
  [["thermaltake"], "/images/brands/thermaltake.svg"],
  [["toshiba"], "/images/brands/toshiba.svg"],
  [["viewsonic"], "/images/brands/viewsonic.svg"],
  [["western-digital", "western digital", "wd"], "/images/brands/western-digital.svg"],
  [["xfx"], "/images/brands/xfx.svg"],
  [["xiaomi"], "/images/brands/xiaomi.svg"],
  [["zotac"], "/images/brands/zotac.svg"],
  [["acer", "predator"], "/images/brands/acer.svg"],
  [["hp", "omen"], "/images/brands/hp.svg"],
  [["lenovo", "legion"], "/images/brands/lenovo.svg"]
];

/** Demo-seeded placeholder logo prefix that produced colored rectangles in early seed runs. */
const DEMO_PLACEHOLDER_PREFIX = "brands/01a236ec";

/** Curated flagship brand showcase with official SVGs. */
export const SHOWCASE_BRANDS: readonly { id: string; name: string; slug: string; logoSrc: string }[] = [
  { id: "showcase-asus", name: "ASUS", slug: "asus", logoSrc: "/images/brands/asus.svg" },
  { id: "showcase-msi", name: "MSI", slug: "msi", logoSrc: "/images/brands/msi.svg" },
  { id: "showcase-gigabyte", name: "Gigabyte", slug: "gigabyte", logoSrc: "/images/brands/gigabyte.svg" },
  { id: "showcase-amd", name: "AMD", slug: "amd", logoSrc: "/images/brands/amd.svg" },
  { id: "showcase-intel", name: "Intel", slug: "intel", logoSrc: "/images/brands/intel.svg" },
  { id: "showcase-nvidia", name: "NVIDIA", slug: "nvidia", logoSrc: "/images/brands/nvidia.svg" },
  { id: "showcase-corsair", name: "Corsair", slug: "corsair", logoSrc: "/images/brands/corsair.svg" },
  { id: "showcase-samsung", name: "Samsung", slug: "samsung", logoSrc: "/images/brands/samsung.svg" },
  { id: "showcase-kingston", name: "Kingston", slug: "kingston", logoSrc: "/images/brands/kingston.svg" },
  { id: "showcase-razer", name: "Razer", slug: "razer", logoSrc: "/images/brands/razer.svg" },
  { id: "showcase-logitech", name: "Logitech", slug: "logitech", logoSrc: "/images/brands/logitech.svg" },
  { id: "showcase-hyperx", name: "HyperX", slug: "hyperx", logoSrc: "/images/brands/hyperx.svg" },
  { id: "showcase-nzxt", name: "NZXT", slug: "nzxt", logoSrc: "/images/brands/nzxt.svg" },
  { id: "showcase-lg", name: "LG", slug: "lg", logoSrc: "/images/brands/lg.svg" },
  { id: "showcase-coolermaster", name: "Cooler Master", slug: "cooler-master", logoSrc: "/images/brands/coolermaster.svg" },
  { id: "showcase-seagate", name: "Seagate", slug: "seagate", logoSrc: "/images/brands/seagate.svg" },
  { id: "showcase-wd", name: "Western Digital", slug: "western-digital", logoSrc: "/images/brands/western-digital.svg" },
  { id: "showcase-steelseries", name: "SteelSeries", slug: "steelseries", logoSrc: "/images/brands/steelseries.svg" }
];

/**
 * Resolves a crisp official brand logo:
 * 1. If a real custom logo was uploaded by the owner (not an old seeded placeholder), use it.
 * 2. Otherwise match one of our bundled brand SVGs (covers 100% of catalog brands).
 * 3. Otherwise return `undefined` (BrandTile renders a clean uniform typographic wordmark).
 */
export function resolveBrandLogo(slug: string, name: string, storageKey?: string | null, uploadedUrl?: string): string | undefined {
  const isDemoPlaceholder = Boolean(storageKey && storageKey.startsWith(DEMO_PLACEHOLDER_PREFIX));
  if (uploadedUrl && !isDemoPlaceholder) return uploadedUrl;
  const hay = `${slug} ${name}`.toLowerCase();
  return BRAND_SVG_MAP.find(([tokens]) => tokens.some((token) => hay.includes(token)))?.[1];
}
