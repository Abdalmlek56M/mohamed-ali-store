import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";

const itemsPath = "/api/v1/store/items";
const routeNames = ["list", "search", "available", "detail"];
const limits = {
  port: [undefined, 1, 65_535],
  vus: [2, 1, 1_000],
  iterations: [5, 1, 1_000],
  "page-size": [24, 1, 60],
  "page-start": [1, 1, 100_000],
  "page-count": [1, 1, 1_000],
  warmup: [1, 0, 20],
  "think-ms": [250, 0, 10_000],
  "timeout-ms": [5_000, 100, 30_000],
  "max-requests": [5_000, 4, 100_000],
};
const usage = `Usage: node scripts/phase12/catalog-load.mjs --port PORT [options]

Target: isolated test API at http://127.0.0.1:PORT, seeded with published items.
Each iteration browses a catalog page, searches page 1, filters the browsed
page by availability, then opens an item from the original page.

${Object.entries(limits).map(([name, [fallback, min, max]]) =>
  `  --${name.padEnd(14)} ${min}–${max}${fallback === undefined ? " (required)" : ` (default ${fallback})`}`).join("\n")}
  --search TERM    Repeat for multiple terms. Defaults to a listed model name.
  --sort SORT      newest (default), price_asc, or price_desc.
  --help           Show this help.

Warmups run serially from page 1. The first request error aborts the run.
JSON latency percentiles cover successful requests. Route rates use total
measurement time, including think time. Normal server caching applies.`;

function readOptions() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        ...Object.fromEntries(Object.keys(limits).map((name) => [name, { type: "string" }])),
        help: { type: "boolean" },
        search: { type: "string", multiple: true, default: [] },
        sort: { type: "string", default: "newest" },
      },
    }));
  } catch {
    throw new Error("Invalid arguments. Run with --help.");
  }
  if (values.help) return null;
  const numbers = Object.fromEntries(Object.entries(limits).map(([name, [fallback, min, max]]) => {
    const raw = values[name];
    const value = raw === undefined ? fallback : /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new Error(`--${name} must be an integer from ${min} to ${max}.`);
    }
    return [name, value];
  }));
  if (!["newest", "price_asc", "price_desc"].includes(values.sort)) {
    throw new Error("--sort must be newest, price_asc, or price_desc.");
  }
  const searchTerms = values.search.map((term) => term.trim());
  if (searchTerms.some((term) => !term || term.length > 200)) {
    throw new Error("--search must be between 1 and 200 characters.");
  }
  if ((numbers.vus * numbers.iterations + numbers.warmup) * routeNames.length > numbers["max-requests"]) {
    throw new Error("The planned warmup and measured requests exceed --max-requests.");
  }
  if (process.env.NODE_USE_ENV_PROXY === "1" ||
    [...process.execArgv, process.env.NODE_OPTIONS ?? ""].some((arg) => arg.includes("--use-env-proxy"))) {
    throw new Error("Turn off the Node environment proxy for this loopback-only driver.");
  }
  return { ...numbers, searchTerms, sort: values.sort };
}

function newStats() {
  return Object.fromEntries(routeNames.map((name) =>
    [name, { timings: [], errors: {}, cancelled: 0, empty: 0 }]));
}

function listUrl({ port, sort, "page-size": pageSize }, page, filters = {}) {
  const url = new URL(itemsPath, `http://127.0.0.1:${port}`);
  url.search = new URLSearchParams({ page, pageSize, sort, ...filters });
  return url;
}

function pickItem(body, index) {
  const candidates = body.items.filter((item) =>
    typeof item?.slug === "string" && /^[a-z0-9-]{1,180}$/.test(item.slug) &&
    (item.slug !== "cards" || /^MA-\d+$/.test(item.code)) &&
    typeof item.modelName === "string" && item.modelName.trim());
  return candidates[index % candidates.length];
}

async function readRoute({ stop, stats, timeoutMs, listSample }, route, url, validate) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = AbortSignal.any([stop.signal, timeout]);
  const started = performance.now();
  let errorKind = "network";
  try {
    const response = await fetch(url, { redirect: "manual", signal, headers: { accept: "application/json" } });
    if (response.status !== 200) {
      errorKind = `http-${response.status}`;
      throw new Error();
    }
    const text = await response.text();
    errorKind = "invalid-response";
    const result = validate(JSON.parse(text));
    const elapsed = performance.now() - started;
    stats[route].timings.push(elapsed);
    if (route === "list") listSample?.timings.push(elapsed);
    if (result.empty) stats[route].empty++;
    return result;
  } catch {
    if (stop.signal.aborted) {
      stats[route].cancelled++;
      return null;
    }
    if (timeout.aborted) errorKind = "timeout";
    const errors = stats[route].errors;
    errors[errorKind] = (errors[errorKind] ?? 0) + 1;
    stop.abort(`${route} ${errorKind}`);
    return null;
  }
}

function validatePage(body, page, pageSize) {
  if (!Array.isArray(body?.items) || body.page !== page || body.pageSize !== pageSize ||
    !Number.isInteger(body.total) || body.total < 0 || body.items.length > pageSize) {
    throw new Error();
  }
  return body;
}

async function browse(config, context, page, index, thinkMs, endsSession) {
  const { stop } = context;
  const readPage = (route, pageNumber, filters, validate) => readRoute(
    context, route, listUrl(config, pageNumber, filters),
    (body) => validate(validatePage(body, pageNumber, config["page-size"])),
  );
  const read = (route, filters, pageNumber = page) => readPage(
    route, pageNumber, filters, (body) => ({ empty: body.items.length === 0 }),
  );
  const item = await readPage("list", page, {}, (body) => {
    const selected = pickItem(body, index);
    if (!selected) throw new Error();
    return selected;
  });
  if (!item) return;
  const search = config.searchTerms.length
    ? config.searchTerms[index % config.searchTerms.length]
    : item.modelName;
  const steps = [
    () => read("search", { search }, 1),
    () => read("available", { inStock: true }),
    () => {
      const key = item.slug === "cards" ? item.code : item.slug;
      return readRoute(context, "detail", new URL(`${itemsPath}/${key}`, listUrl(config, page)), (body) => {
        if (body?.slug !== item.slug) throw new Error();
        return { empty: false };
      });
    },
  ];
  for (const step of steps) {
    if (thinkMs) await delay(thinkMs, undefined, { signal: stop.signal }).catch(() => {});
    if (stop.signal.aborted || !await step()) return;
  }
  if (thinkMs && !endsSession && !stop.signal.aborted) {
    await delay(thinkMs, undefined, { signal: stop.signal }).catch(() => {});
  }
}

function summarize(stats, elapsedMs) {
  return Object.fromEntries(Object.entries(stats).map(([route, counts]) => {
    const { timings, errors, cancelled, empty } = counts;
    timings.sort((a, b) => a - b);
    const ok = timings.length;
    const percentile = (p) => ok ? Number(timings[Math.ceil(ok * p) - 1].toFixed(2)) : null;
    return [route, {
      ok,
      errors,
      errorCount: Object.values(errors).reduce((total, count) => total + count, 0),
      cancelled,
      empty,
      successfulRequestsPerSecond: elapsedMs > 0 ? Number((ok * 1_000 / elapsedMs).toFixed(2)) : 0,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      p99Ms: percentile(0.99),
    }];
  }));
}

async function run(config) {
  const stop = new AbortController();
  const warmup = { stop, stats: newStats(), timeoutMs: config["timeout-ms"] };
  const measured = { ...warmup, stats: newStats() };
  const listPhases = { first: newStats().list, subsequent: newStats().list };
  const interrupt = () => stop.abort("interrupted");
  process.on("SIGINT", interrupt);
  const warmupStarted = performance.now();
  for (let i = 0; i < config.warmup && !stop.signal.aborted; i++) {
    await browse(config, warmup, 1, i, 0, true);
  }
  const started = performance.now();
  if (!stop.signal.aborted) {
    await Promise.all(Array.from({ length: config.vus }, async (_, vu) => {
      for (let i = 0; i < config.iterations && !stop.signal.aborted; i++) {
        const index = i * config.vus + vu;
        const page = config["page-start"] + index % config["page-count"];
        const listSample = i === 0 ? listPhases.first : listPhases.subsequent;
        await browse(config, { ...measured, listSample }, page, index, config["think-ms"], i + 1 === config.iterations);
      }
    }));
  }
  process.off("SIGINT", interrupt);
  const elapsedMs = performance.now() - started;
  const { searchTerms, port, ...settings } = config;
  console.log(JSON.stringify({
    ...settings,
    searchTermCount: searchTerms.length,
    stopped: stop.signal.reason ?? null,
    warmup: {
      iterations: config.warmup,
      elapsedMs: Math.round(started - warmupStarted),
      routes: summarize(warmup.stats, started - warmupStarted),
    },
    measured: {
      elapsedMs: Math.round(elapsedMs), routes: summarize(measured.stats, elapsedMs),
      listLatency: Object.fromEntries(Object.entries(summarize(listPhases, elapsedMs))
        .map(([phase, { ok, p50Ms, p95Ms, p99Ms }]) => [phase, { ok, p50Ms, p95Ms, p99Ms }])),
    },
  }, null, 2));
  if (stop.signal.aborted) process.exitCode = 1;
}

try {
  const config = readOptions();
  if (config) await run(config);
  else console.log(usage);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
