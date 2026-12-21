import assert from "node:assert/strict";
import { test } from "node:test";
import { publishedSlugs, sitemapXml } from "./sitemap-rules.ts";

test("a bilingual catalog beyond 24k lists each product once per locale, including the last partial page", () => {
  const paths = Array.from({ length: 25001 }, (_, i) => "/p/part-" + i);
  const render = (id: string | null) => sitemapXml(paths, ["ar", "en"], id);
  const pages = [...render(null)!.matchAll(/part=(\d+)<\/loc>/g)];
  assert.equal(pages.length, 6);
  const urls = new Set<string>();
  for (const [, id] of pages) {
    assert.ok(id);
    const xml = render(id)!;
    assert.ok(Buffer.byteLength(xml) < 50 * 1024 * 1024);
    for (const [, url] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      assert.ok(url);
      assert.ok(!urls.has(url));
      urls.add(url);
    }
  }
  assert.equal(urls.size, paths.length * 2);
  assert.match(render("6")!, /ar\/p\/part-25000/);
  assert.match(render("6")!, /hreflang="x-default"/);
  for (const id of ["0", "-1", "1.1", "01", "", "7"]) assert.equal(render(id), null);
});

test("small single-language maps keep their direct URL set and escape query strings", () => {
  const xml = sitemapXml(["/products?a=1&b=2"], ["en"], null)!;
  assert.match(xml, /<urlset/);
  assert.match(xml, /a=1&amp;b=2/);
  assert.doesNotMatch(xml, /hreflang/);
});

test("cursor batches continue to exhaustion and reject stalled or failed sources", async () => {
  const batches = [["a", "b"], ["c"], []];
  assert.deepEqual(await publishedSlugs(async () => batches.shift()!), ["a", "b", "c"]);
  await assert.rejects(publishedSlugs(async () => ["repeat"]), /cursor/);
  await assert.rejects(publishedSlugs(async () => { throw new Error("offline"); }), /offline/);
});
