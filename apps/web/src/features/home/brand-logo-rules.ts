/** 58 verified real official brand logos (SVG & PNG) bundled in `public/images/brands/`. */
const BRAND_LOGO_MAP: readonly [readonly string[], string][] = [
  [["adata", "xpg"], "/images/brands/adata.svg"],
  [["amd", "ryzen", "radeon"], "/images/brands/amd.svg"],
  [["antec"], "/images/brands/antec.png"],
  [["aoc"], "/images/brands/aoc.png"],
  [["arctic"], "/images/brands/arctic.png"],
  [["asrock"], "/images/brands/asrock.svg"],
  [["asus", "tuf"], "/images/brands/asus.svg"],
  [["rog"], "/images/brands/republicofgamers.svg"],
  [["be-quiet", "be quiet"], "/images/brands/be-quiet.svg"],
  [["benq", "zowie"], "/images/brands/benq.svg"],
  [["cooler-master", "cooler master"], "/images/brands/coolermaster.svg"],
  [["corsair"], "/images/brands/corsair.svg"],
  [["cougar"], "/images/brands/cougar.png"],
  [["crucial"], "/images/brands/crucial.svg"],
  [["deepcool"], "/images/brands/deepcool.svg"],
  [["dell", "alienware"], "/images/brands/dell.svg"],
  [["elgato"], "/images/brands/elgato.svg"],
  [["evga"], "/images/brands/evga.svg"],
  [["fractal-design", "fractal design", "fractal"], "/images/brands/fractal-design.svg"],
  [["fsp"], "/images/brands/fsp.svg"],
  [["g-skill", "g.skill", "gskill"], "/images/brands/g-skill.png"],
  [["galax", "kfa2"], "/images/brands/galax.png"],
  [["gigabyte", "aorus"], "/images/brands/gigabyte.svg"],
  [["hyperx"], "/images/brands/hyperx.svg"],
  [["inno3d"], "/images/brands/inno3d.png"],
  [["intel", "core"], "/images/brands/intel.svg"],
  [["kingston", "fury"], "/images/brands/kingston.svg"],
  [["lg"], "/images/brands/lg.svg"],
  [["lexar"], "/images/brands/lexar.svg"],
  [["lian-li", "lian li"], "/images/brands/lian-li.svg"],
  [["logitech"], "/images/brands/logitech.svg"],
  [["montech"], "/images/brands/montech.png"],
  [["msi"], "/images/brands/msi.svg"],
  [["nvidia", "geforce", "rtx"], "/images/brands/nvidia.svg"],
  [["nzxt"], "/images/brands/nzxt.svg"],
  [["noctua"], "/images/brands/noctua.svg"],
  [["patriot", "viper"], "/images/brands/patriot.svg"],
  [["phanteks"], "/images/brands/phanteks.svg"],
  [["razer"], "/images/brands/razer.svg"],
  [["redragon"], "/images/brands/redragon.svg"],
  [["samsung"], "/images/brands/samsung.svg"],
  [["sandisk"], "/images/brands/sandisk.svg"],
  [["sapphire"], "/images/brands/sapphire.svg"],
  [["seagate"], "/images/brands/seagate.svg"],
  [["seasonic"], "/images/brands/seasonic.svg"],
  [["steelseries"], "/images/brands/steelseries.svg"],
  [["teamgroup", "team group", "t-force"], "/images/brands/teamgroup.png"],
  [["thermaltake"], "/images/brands/thermaltake.svg"],
  [["toshiba"], "/images/brands/toshiba.svg"],
  [["viewsonic"], "/images/brands/viewsonic.svg"],
  [["western-digital", "western digital", "wd"], "/images/brands/western-digital.svg"],
  [["xfx"], "/images/brands/xfx.svg"],
  [["xiaomi"], "/images/brands/xiaomi.svg"],
  [["xigmatek"], "/images/brands/xigmatek.png"],
  [["zotac"], "/images/brands/zotac.png"],
  [["acer", "predator"], "/images/brands/acer.svg"],
  [["hp", "omen"], "/images/brands/hp.svg"],
  [["lenovo", "legion"], "/images/brands/lenovo.svg"]
];

/** Demo-seeded placeholder logo prefix that produced colored rectangles in early seed runs. */
const DEMO_PLACEHOLDER_PREFIX = "brands/01a236ec";

/** Curated flagship brand showcase with verified real official logos. */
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
  { id: "showcase-lian-li", name: "Lian Li", slug: "lian-li", logoSrc: "/images/brands/lian-li.svg" },
  { id: "showcase-g-skill", name: "G.Skill", slug: "g-skill", logoSrc: "/images/brands/g-skill.png" },
  { id: "showcase-lg", name: "LG", slug: "lg", logoSrc: "/images/brands/lg.svg" },
  { id: "showcase-coolermaster", name: "Cooler Master", slug: "cooler-master", logoSrc: "/images/brands/coolermaster.svg" },
  { id: "showcase-seagate", name: "Seagate", slug: "seagate", logoSrc: "/images/brands/seagate.svg" },
  { id: "showcase-wd", name: "Western Digital", slug: "western-digital", logoSrc: "/images/brands/western-digital.svg" },
  { id: "showcase-steelseries", name: "SteelSeries", slug: "steelseries", logoSrc: "/images/brands/steelseries.svg" }
];

/**
 * Resolves a verified real official brand logo:
 * 1. If a real custom logo was uploaded by the owner (not an old seeded placeholder), use it.
 * 2. Otherwise match one of our 58 verified real official brand logos.
 * 3. Otherwise return `undefined` (BrandTile renders the brand name in uniform typography).
 */
export function resolveBrandLogo(slug: string, name: string, storageKey?: string | null, uploadedUrl?: string): string | undefined {
  const isDemoPlaceholder = Boolean(storageKey && storageKey.startsWith(DEMO_PLACEHOLDER_PREFIX));
  if (uploadedUrl && !isDemoPlaceholder) return uploadedUrl;
  const hay = `${slug} ${name}`.toLowerCase();
  return BRAND_LOGO_MAP.find(([tokens]) => tokens.some((token) => hay.includes(token)))?.[1];
}
