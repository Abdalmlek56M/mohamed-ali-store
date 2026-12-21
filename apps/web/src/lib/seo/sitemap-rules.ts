import { absoluteUrl, languageAlternates, localizedPath } from "./urls.ts";

// Keep bilingual entries together and leave space for alternate links.
const PAGE_SIZE = 5000;
const XML = '<?xml version="1.0" encoding="UTF-8"?>';
const escapeXml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export async function publishedSlugs(load: (after?: string) => Promise<string[]>): Promise<string[]> {
  const found = new Set<string>();
  let after: string | undefined;
  for (;;) {
    const batch = await load(after);
    if (!batch.length) return [...found];
    const cursor = batch.at(-1);
    if (!cursor || found.has(cursor)) throw new Error("Sitemap cursor did not advance");
    for (const slug of batch) found.add(slug);
    after = cursor;
  }
}

function entry(path: string, locales: readonly string[]) {
  const links = locales.length > 1 ? Object.entries(languageAlternates(path, locales))
    .map(([lang, url]) => '<xhtml:link rel="alternate" hreflang="' + lang + '" href="' + escapeXml(url) + '"/>').join("") : "";
  return locales.map(locale => "<url><loc>" + escapeXml(absoluteUrl(localizedPath(locale, path))) + "</loc>" + links + "</url>").join("");
}

export function sitemapXml(paths: readonly string[], locales: readonly string[], part: string | null): string | null {
  const pages = Math.ceil(paths.length / PAGE_SIZE);
  if (part === null && pages > 1) {
    const links = Array.from({ length: pages }, (_, index) =>
      "<sitemap><loc>" + escapeXml(absoluteUrl("/sitemap.xml?part=" + (index + 1))) + "</loc></sitemap>");
    return XML + '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + links.join("") + "</sitemapindex>";
  }
  const page = Number(part ?? 1);
  if (page < 1 || page > pages || !Number.isInteger(page) || (part !== null && String(page) !== part)) return null;
  const section = paths.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return XML + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' +
    section.map(path => entry(path, locales)).join("") + "</urlset>";
}
