export function readIds(raw: string): string[] {
  if (!raw) return [];
  try {
    const ids: unknown = JSON.parse(raw);
    return Array.isArray(ids) ? [...new Set(ids.filter((id) => typeof id === "string" && id !== ""))] : [];
  } catch {
    return [];
  }
}
