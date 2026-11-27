export function categoryHref(slug: string): string {
  return `/products?category=${encodeURIComponent(slug)}`;
}
