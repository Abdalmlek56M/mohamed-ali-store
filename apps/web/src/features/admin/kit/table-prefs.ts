export type TableViewMode = "table" | "cards";

export interface TablePrefs {
  hidden: readonly string[];
  view: TableViewMode;
}

const DEFAULT_PREFS: TablePrefs = { hidden: [], view: "table" };

/** Columns that are structural (checkboxes / row actions) and cannot be hidden. */
export function isToggleableColumn(column: { key: string; header: string; pinned?: boolean }): boolean {
  return Boolean(column.header) && !column.pinned && column.key !== "select" && column.key !== "actions";
}

/** Toggles a column's hidden state while guaranteeing at least one toggleable column remains visible. */
export function toggleHiddenColumn(
  currentHidden: readonly string[],
  key: string,
  toggleableKeys: readonly string[]
): string[] {
  const hiddenSet = new Set(currentHidden.filter((k) => toggleableKeys.includes(k)));
  if (hiddenSet.has(key)) {
    hiddenSet.delete(key);
    return [...hiddenSet];
  }
  const visibleCount = toggleableKeys.filter((k) => !hiddenSet.has(k)).length;
  if (visibleCount <= 1) return [...hiddenSet];
  hiddenSet.add(key);
  return [...hiddenSet];
}

/** Filters columns by the user's hidden set, always keeping pinned/structural columns and at least one data column. */
export function visibleColumns<T extends { key: string; header: string; pinned?: boolean }>(
  columns: readonly T[],
  hidden: readonly string[]
): T[] {
  if (hidden.length === 0) return [...columns];
  const hiddenSet = new Set(hidden);
  const toggleable = columns.filter(isToggleableColumn);
  const keptToggleable = toggleable.filter((c) => !hiddenSet.has(c.key));
  if (keptToggleable.length === 0) return [...columns];
  return columns.filter((c) => !isToggleableColumn(c) || !hiddenSet.has(c.key));
}

/** Parses saved table preferences safely, falling back to defaults on corrupt or missing JSON. */
export function parseTablePrefs(raw: string | null): TablePrefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return DEFAULT_PREFS;
    const obj = parsed as Record<string, unknown>;
    const hidden = Array.isArray(obj.hidden) ? obj.hidden.filter((v): v is string => typeof v === "string") : [];
    const view: TableViewMode = obj.view === "cards" ? "cards" : "table";
    return { hidden, view };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function tablePrefsKey(tableId: string): string {
  return `mas-table-prefs:${tableId}`;
}
