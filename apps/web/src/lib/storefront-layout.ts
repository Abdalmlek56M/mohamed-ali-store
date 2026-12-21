import type { Schemas } from "@mas/api-client";
import { normalizeBannerRows, type BannerRow } from "./banner-row-rules.ts";

export type HeaderNavKey = "builds" | "builder" | "new" | "used" | "offers" | "warranty" | "sell";
export type HeroLayoutMode = "split" | "fullSlider" | "static" | "collage";
export type MobileHeroLayoutMode = "inherit" | "fullSlider" | "static";
export type SectionSourceMode = "auto" | "category" | "manual";
export type SectionConditionFilter = "all" | "New" | "Used";
export type SectionLayoutStyle = "rail" | "grid" | "compact";
export type CatalogCardVariant = "grid" | "compact";

export const DEFAULT_HEADER_NAV_ORDER: readonly HeaderNavKey[] = [
  "builds",
  "builder",
  "new",
  "used",
  "offers",
  "warranty",
  "sell"
];

export const BUILT_IN_SECTION_KEYS = [
  "hero",
  "categories",
  "stripBanners",
  "offers",
  "categoryRails",
  "latest",
  "readyBuilds",
  "features",
  "brands",
  "faq"
] as const;

export type BuiltInSectionKey = (typeof BUILT_IN_SECTION_KEYS)[number];

export interface HeaderNavLink {
  key: HeaderNavKey;
  visible: boolean;
}

export interface HeaderLayout {
  showTopBar: boolean;
  showAnnouncement: boolean;
  announcementTextAr: string | null;
  announcementTextEn: string | null;
  stickyHeader: boolean;
  navLinks: HeaderNavLink[];
}

export interface CustomizerSection {
  id: string;
  type: "builtIn" | "productCollection";
  visible: boolean;
  mobileVisible: boolean;
  titleAr: string | null;
  titleEn: string | null;
  sourceMode: SectionSourceMode;
  categorySlug: string | null;
  condition: SectionConditionFilter;
  itemCodes: string[];
  itemLimit: number;
  columnsDesktop: number;
  columnsMobile: number;
  layoutStyle: SectionLayoutStyle;
}

export interface HomepageLayout {
  bannerRows: BannerRow[];
  heroLayout: HeroLayoutMode;
  mobileHeroLayout: MobileHeroLayoutMode;
  stripColumnsDesktop: number;
  stripColumnsMobile: number;
  sections: CustomizerSection[];
}

export interface CatalogLayout {
  cardVariant: CatalogCardVariant;
  showSpecsOnCard: boolean;
  showBrandOnCard: boolean;
  showQuickView: boolean;
  desktopGridColumns: number;
  mobileGridColumns: number;
}

export interface FooterLayout {
  showContactBlock: boolean;
  showPaymentMarks: boolean;
  showSocialLinks: boolean;
  taglineAr: string | null;
  taglineEn: string | null;
}

export interface StorefrontLayout {
  header: HeaderLayout;
  homepage: HomepageLayout;
  catalog: CatalogLayout;
  footer: FooterLayout;
}

export function defaultStorefrontLayout(): StorefrontLayout {
  return {
    header: {
      showTopBar: true,
      showAnnouncement: false,
      announcementTextAr: null,
      announcementTextEn: null,
      stickyHeader: true,
      navLinks: DEFAULT_HEADER_NAV_ORDER.map((key) => ({ key, visible: true }))
    },
    homepage: {
      heroLayout: "split",
      mobileHeroLayout: "inherit",
      stripColumnsDesktop: 2,
      bannerRows: [],
      stripColumnsMobile: 1,
      sections: BUILT_IN_SECTION_KEYS.map((id) => ({
        id,
        type: "builtIn",
        visible: true,
        mobileVisible: true,
        titleAr: null,
        titleEn: null,
        sourceMode: "auto",
        categorySlug: null,
        condition: "all",
        itemCodes: [],
        itemLimit: id === "latest" ? 10 : 12,
        columnsDesktop: 4,
        columnsMobile: 2,
        layoutStyle: "rail"
      }))
    },
    catalog: {
      cardVariant: "grid",
      showSpecsOnCard: true,
      showBrandOnCard: true,
      showQuickView: true,
      desktopGridColumns: 4,
      mobileGridColumns: 2
    },
    footer: {
      showContactBlock: true,
      showPaymentMarks: true,
      showSocialLinks: true,
      taglineAr: null,
      taglineEn: null
    }
  };
}

function asHeroLayout(raw: string | null | undefined): HeroLayoutMode {
  return raw === "fullSlider" || raw === "static" || raw === "collage" ? raw : "split";
}

function asMobileHeroLayout(raw: string | null | undefined): MobileHeroLayoutMode {
  return raw === "fullSlider" || raw === "static" ? raw : "inherit";
}

function asSourceMode(raw: string | null | undefined): SectionSourceMode {
  return raw === "category" || raw === "manual" ? raw : "auto";
}

function asCondition(raw: string | null | undefined): SectionConditionFilter {
  return raw === "New" || raw === "Used" ? raw : "all";
}

function asLayoutStyle(raw: string | null | undefined): SectionLayoutStyle {
  return raw === "grid" || raw === "compact" ? raw : "rail";
}

function clamp(value: number | null | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Normalizes an API StorefrontLayoutConfig payload into a complete, non-null StorefrontLayout. */
export function normalizeStorefrontLayout(raw: Schemas["StorefrontLayoutConfig"] | null | undefined): StorefrontLayout {
  const fallback = defaultStorefrontLayout();
  if (!raw) return fallback;

  const validNav = new Set<string>(DEFAULT_HEADER_NAV_ORDER);
  const seenNav = new Set<string>();
  const navLinks: HeaderNavLink[] = [];
  for (const item of raw.header?.navLinks ?? []) {
    if (item?.key && validNav.has(item.key) && !seenNav.has(item.key)) {
      seenNav.add(item.key);
      navLinks.push({ key: item.key as HeaderNavKey, visible: item.visible ?? true });
    }
  }
  for (const key of DEFAULT_HEADER_NAV_ORDER) {
    if (!seenNav.has(key)) navLinks.push({ key, visible: true });
  }

  const builtInSet = new Set<string>(BUILT_IN_SECTION_KEYS);
  const seenSections = new Set<string>();
  const sections: CustomizerSection[] = [];
  for (const entry of raw.homepage?.sections ?? []) {
    if (!entry?.id || seenSections.has(entry.id)) continue;
    seenSections.add(entry.id);
    const isBuiltIn = builtInSet.has(entry.id);
    sections.push({
      id: entry.id,
      type: isBuiltIn ? "builtIn" : "productCollection",
      visible: entry.visible ?? true,
      mobileVisible: entry.mobileVisible ?? entry.visible ?? true,
      titleAr: entry.titleAr?.trim() || null,
      titleEn: entry.titleEn?.trim() || null,
      sourceMode: asSourceMode(entry.sourceMode),
      categorySlug: entry.categorySlug?.trim() || null,
      condition: asCondition(entry.condition),
      itemCodes: (entry.itemCodes ?? []).filter((c): c is string => Boolean(c?.trim())).slice(0, 24),
      itemLimit: clamp(entry.itemLimit, 2, 24, 12),
      columnsDesktop: clamp(entry.columnsDesktop, 2, 6, 4),
      columnsMobile: clamp(entry.columnsMobile, 1, 2, 2),
      layoutStyle: asLayoutStyle(entry.layoutStyle)
    });
  }
  for (const key of BUILT_IN_SECTION_KEYS) {
    if (!seenSections.has(key)) {
      sections.push({
        id: key,
        type: "builtIn",
        visible: true,
        mobileVisible: true,
        titleAr: null,
        titleEn: null,
        sourceMode: "auto",
        categorySlug: null,
        condition: "all",
        itemCodes: [],
        itemLimit: key === "latest" ? 10 : 12,
        columnsDesktop: 4,
        columnsMobile: 2,
        layoutStyle: "rail"
      });
    }
  }

  return {
    header: {
      showTopBar: raw.header?.showTopBar ?? fallback.header.showTopBar,
      showAnnouncement: raw.header?.showAnnouncement ?? fallback.header.showAnnouncement,
      announcementTextAr: raw.header?.announcementTextAr?.trim() || null,
      announcementTextEn: raw.header?.announcementTextEn?.trim() || null,
      stickyHeader: raw.header?.stickyHeader ?? fallback.header.stickyHeader,
      navLinks
    },
    homepage: {
      heroLayout: asHeroLayout(raw.homepage?.heroLayout),
      mobileHeroLayout: asMobileHeroLayout(raw.homepage?.mobileHeroLayout),
      stripColumnsDesktop: clamp(raw.homepage?.stripColumnsDesktop, 1, 4, 2),
      bannerRows: normalizeBannerRows(raw.homepage?.bannerRows),
      stripColumnsMobile: clamp(raw.homepage?.stripColumnsMobile, 1, 2, 1),
      sections
    },
    catalog: {
      cardVariant: raw.catalog?.cardVariant === "compact" ? "compact" : "grid",
      showSpecsOnCard: raw.catalog?.showSpecsOnCard ?? true,
      showBrandOnCard: raw.catalog?.showBrandOnCard ?? true,
      showQuickView: raw.catalog?.showQuickView ?? true,
      desktopGridColumns: clamp(raw.catalog?.desktopGridColumns, 3, 5, 4),
      mobileGridColumns: clamp(raw.catalog?.mobileGridColumns, 1, 2, 2)
    },
    footer: {
      showContactBlock: raw.footer?.showContactBlock ?? true,
      showPaymentMarks: raw.footer?.showPaymentMarks ?? true,
      showSocialLinks: raw.footer?.showSocialLinks ?? true,
      taglineAr: raw.footer?.taglineAr?.trim() || null,
      taglineEn: raw.footer?.taglineEn?.trim() || null
    }
  };
}

/** Responsive Tailwind visibility class for desktop + mobile visibility flags (null = hidden on both). */
export function sectionVisibilityClass(desktopVisible: boolean, mobileVisible: boolean): string | null {
  if (!desktopVisible && !mobileVisible) return null;
  if (desktopVisible && mobileVisible) return "";
  if (desktopVisible) return "hidden md:block";
  return "md:hidden";
}

/** Responsive Tailwind grid column classes for custom product collections and catalog grids. */
export function responsiveGridClass(desktopCols: number, mobileCols: number): string {
  const mobile = mobileCols === 1 ? "grid-cols-1" : "grid-cols-2";
  const desktop =
    desktopCols <= 2
      ? "md:grid-cols-2"
      : desktopCols === 3
        ? "md:grid-cols-3"
        : desktopCols === 4
          ? "md:grid-cols-3 lg:grid-cols-4"
          : desktopCols === 5
            ? "md:grid-cols-3 lg:grid-cols-5"
            : "md:grid-cols-3 lg:grid-cols-6";
  return `${mobile} ${desktop}`;
}

/** Responsive Tailwind grid columns for promotional strip banners. */
export function stripBannerGridClass(count: number, desktopCols: number, mobileCols: number): string {
  const effDesktop = Math.min(Math.max(1, count), Math.max(1, Math.min(4, desktopCols)));
  const effMobile = Math.min(Math.max(1, count), Math.max(1, Math.min(2, mobileCols)));
  const mobile = effMobile === 2 ? "grid-cols-2" : "grid-cols-1";
  const desktop =
    effDesktop === 1
      ? "md:grid-cols-1"
      : effDesktop === 2
        ? "md:grid-cols-2"
        : effDesktop === 3
          ? "md:grid-cols-3"
          : "md:grid-cols-2 lg:grid-cols-4";
  // Give a lone final ad the entire row, independently at each breakpoint.
  const remainder = [
    effMobile === 2 && count % 2 === 1 && "max-md:[&>*:last-child]:col-span-full",
    effDesktop === 4 && count % 2 === 1 && "md:max-lg:[&>*:last-child]:col-span-full",
    effDesktop === 4 && count % 4 === 1 && "lg:[&>*:last-child]:col-span-full",
    (effDesktop === 2 || effDesktop === 3) && count % effDesktop === 1 && "md:[&>*:last-child]:col-span-full"
  ].filter(Boolean);
  return ["grid gap-4", mobile, desktop, ...remainder].join(" ");
}
