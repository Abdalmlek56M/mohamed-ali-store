// Only for the local production build with an isolated A14 catalog. Fixed 6 readers, 39 total GETs.
import assert from "node:assert/strict";
import { get } from "node:http";
import { gunzipSync } from "node:zlib";

const port = Number(process.argv[2]);
const locale = process.argv[3] ?? "ar";
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535 && ["ar", "en"].includes(locale),
  "Usage: node scripts/a14/catalog-html.mjs PORT [ar|en]");
const path = locale === "ar" ? "/ar/products" : "/products";
const durations = [], sizes = [], compressed = [];
const percentile = (values, q) => Math.round(values.sort((a, b) => a - b)[Math.ceil(values.length * q) - 1]);

async function visit(measure) {
  const start = performance.now();
  const response = await new Promise((resolve, reject) => {
    const request = get({ hostname: "localhost", port, path, headers: { "Accept-Encoding": "gzip" },
      signal: AbortSignal.timeout(30000) }, resolve);
    request.on("error", reject);
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["content-encoding"], "gzip");
  const parts = [];
  for await (const part of response) parts.push(part);
  const ms = performance.now() - start;
  const body = Buffer.concat(parts);
  const html = gunzipSync(body);
  assert.equal(html.toString().match(/<article[^>]+mas-product-card/g)?.length, 24);
  if (measure) {
    durations.push(ms);
    sizes.push(html.length);
    compressed.push(body.length);
  }
}

for (let i = 0; i < 3; i++) await visit(false);
const start = performance.now();
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let i = 0; i < 6; i++) await visit(true);
}));
console.log(JSON.stringify({
  locale, total: durations.length, ms: Math.round(performance.now() - start),
  bytes: percentile(sizes, .5), compressed: percentile(compressed, .5),
  p50: percentile(durations, .5), p95: percentile(durations, .95),
}));
