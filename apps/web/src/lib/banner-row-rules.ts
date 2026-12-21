export const ROW_SLOTS = { full: 1, equal: 2, wideFirst: 2, wideLast: 2, thirds: 3 } as const;
export type RowLayout = keyof typeof ROW_SLOTS;
export interface BannerRow {
  layout: RowLayout;
  bannerIds: string[];
  reverseMobile: boolean;
}
export const MAX_ROWS = 24;

export function normalizeBannerRows(rows?: readonly { layout: string; bannerIds: string[]; reverseMobile?: boolean }[] | null): BannerRow[] {
  return (rows ?? []).flatMap(row => {
    if (!Object.hasOwn(ROW_SLOTS, row.layout) || !row.bannerIds?.length) return [];
    return [{ layout: row.layout as RowLayout, bannerIds: [...row.bannerIds], reverseMobile: !!row.reverseMobile }];
  });
}

/** A scheduled or deleted ad must never pull a different campaign into its slot. */
export function planBannerRows<T extends { id: string }>(rows: readonly BannerRow[], banners: readonly T[]) {
  const available = new Map(banners.map(b => [b.id, b]));
  const groups = rows.flatMap(row => {
    const items = row.bannerIds.flatMap(id => {
      const item = available.get(id);
      available.delete(id);
      return item ? [item] : [];
    });
    if (!items.length) return [];
    const layout: RowLayout = items.length === 1 ? "full" : items.length === 2 && row.layout === "thirds" ? "equal" : row.layout;
    return [{ layout, items, reverseMobile: row.reverseMobile }];
  });
  return { groups, remaining: [...available.values()] };
}

export function changeRowLayout(row: BannerRow, layout: RowLayout): BannerRow {
  return { ...row, layout, bannerIds: row.bannerIds.slice(0, ROW_SLOTS[layout]) };
}

/** Selecting an assigned banner swaps slots rather than silently duplicating or unplacing it. */
export function placeBanner(rows: BannerRow[], index: number, slot: number, id: string): BannerRow[] {
  const target = rows[index];
  if (!target || slot < 0 || slot > target.bannerIds.length || slot >= ROW_SLOTS[target.layout]) return rows;
  const previous = target.bannerIds[slot];
  if (id === previous || (!previous && rows.some(row => row.bannerIds.includes(id)))) return rows;
  return rows.flatMap((row, at) => {
    const ids = row.bannerIds.map(value => value === id ? previous! : value);
    if (at === index) {
      if (id) ids[slot] = id;
      else ids.splice(slot, 1);
    }
    return ids.length ? [{ ...row, bannerIds: ids }] : [];
  });
}

export function rowGrid(layout: RowLayout) {
  return {
    full: "md:grid-cols-1",
    equal: "md:grid-cols-2",
    wideFirst: "md:grid-cols-[2fr_1fr]",
    wideLast: "md:grid-cols-[1fr_2fr]",
    thirds: "md:grid-cols-3"
  }[layout];
}
