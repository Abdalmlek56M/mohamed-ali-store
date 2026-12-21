export const SLUG_LIMIT = 160;

export function normalizeSlug(value: string): string {
  return value.trim().normalize("NFKC").toLowerCase();
}

export function validSlug(value: string): boolean {
  const slug = normalizeSlug(value);
  return value.trim().length <= SLUG_LIMIT && slug.length <= SLUG_LIMIT && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);
}
