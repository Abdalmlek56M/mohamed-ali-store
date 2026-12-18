/** Pure helpers for the unified Storefront Customizer (section editing, ordering, viewport presets, dirty checks). */
import type { CustomizerSection, HeaderNavLink, StorefrontLayout } from "../../../lib/storefront-layout.ts";

export type PreviewViewport = "mobile" | "tablet" | "desktop";

export const VIEWPORT_WIDTHS: Record<PreviewViewport, string> = {
  mobile: "375px",
  tablet: "768px",
  desktop: "100%"
};

export const MAX_CUSTOM_SECTIONS = 12;
export const MAX_MANUAL_ITEM_CODES = 24;

/** Reorders an array by moving the entry with `activeId` onto `overId`'s position. */
export function moveItemById<T>(items: readonly T[], getId: (item: T) => string, activeId: string, overId: string): T[] {
  if (activeId === overId) return [...items];
  const from = items.findIndex((item) => getId(item) === activeId);
  const to = items.findIndex((item) => getId(item) === overId);
  if (from < 0 || to < 0) return [...items];
  const copy = [...items];
  const [moved] = copy.splice(from, 1);
  if (!moved) return [...items];
  copy.splice(to, 0, moved);
  return copy;
}

/** Moves an array entry one step up (-1) or down (+1). */
export function stepItem<T>(items: readonly T[], index: number, delta: -1 | 1): T[] {
  const next = index + delta;
  if (index < 0 || index >= items.length || next < 0 || next >= items.length) return [...items];
  const copy = [...items];
  const [moved] = copy.splice(index, 1);
  if (!moved) return [...items];
  copy.splice(next, 0, moved);
  return copy;
}

/** Creates a brand-new repeatable productCollection section with a unique stable id. */
export function createCustomSection(existing: readonly CustomizerSection[]): CustomizerSection | null {
  const customCount = existing.filter((s) => s.type === "productCollection").length;
  if (customCount >= MAX_CUSTOM_SECTIONS) return null;
  const used = new Set(existing.map((s) => s.id));
  let n = customCount + 1;
  while (used.has(`collection-${n}`)) n++;
  return {
    id: `collection-${n}`,
    type: "productCollection",
    visible: true,
    mobileVisible: true,
    titleAr: "قسم منتجات مخصص",
    titleEn: "Featured Collection",
    sourceMode: "auto",
    categorySlug: null,
    condition: "all",
    itemCodes: [],
    itemLimit: 8,
    columnsDesktop: 4,
    columnsMobile: 2,
    layoutStyle: "grid"
  };
}

/** Patches one section by id without mutating the original list. */
export function patchSection(
  sections: readonly CustomizerSection[],
  id: string,
  patch: Partial<CustomizerSection>
): CustomizerSection[] {
  return sections.map((section) => (section.id === id ? { ...section, ...patch } : section));
}

/** Removes a custom productCollection section (built-in sections are never deleted, only hidden). */
export function removeCustomSection(sections: readonly CustomizerSection[], id: string): CustomizerSection[] {
  return sections.filter((section) => section.id !== id || section.type === "builtIn");
}

/** Toggles one header navigation link's visibility. */
export function toggleHeaderNavLink(links: readonly HeaderNavLink[], key: HeaderNavLink["key"]): HeaderNavLink[] {
  return links.map((link) => (link.key === key ? { ...link, visible: !link.visible } : link));
}

/** Adds an item code to a manual section (deduplicated, capped at MAX_MANUAL_ITEM_CODES). */
export function addManualCode(codes: readonly string[], code: string): string[] {
  const clean = code.trim();
  if (!clean) return [...codes];
  if (codes.some((c) => c.toLowerCase() === clean.toLowerCase())) return [...codes];
  if (codes.length >= MAX_MANUAL_ITEM_CODES) return [...codes];
  return [...codes, clean];
}

/** Removes an item code from a manual section. */
export function removeManualCode(codes: readonly string[], code: string): string[] {
  return codes.filter((c) => c.toLowerCase() !== code.trim().toLowerCase());
}

/** Deterministic equality check between two StorefrontLayout objects for dirty tracking. */
export function layoutsEqual(a: StorefrontLayout, b: StorefrontLayout): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
