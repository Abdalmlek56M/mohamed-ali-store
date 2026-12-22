// Optional, off the store host. Use a separate deployment and secrets per store.
import { timingSafeEqual } from "node:crypto";

const components = new Map([
  ["health", "جاهزية المتجر"],
  ["beta", "صفحة التجربة الخاصة"],
  ["catalog", "كتالوج المنتجات"],
  ["store", "مراقبة المتجر"],
  ["backup", "النسخ الاحتياطي"]
]);
const events = new Map([["/started", "تنبيه"], ["/resolved", "تم التعافي"]]);
const encoder = new TextEncoder();
const reply = status => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function relay(request, env, send = fetch) {
  const url = new URL(request.url);
  if (request.method !== "POST" || !events.has(url.pathname) || url.search) return reply(404);
  if (!/^[a-zA-Z0-9_-]{32,128}$/.test(env.MAS_HOOK_KEY ?? "") ||
      !/^[0-9]+:[a-zA-Z0-9_-]{20,}$/.test(env.TELEGRAM_BOT_TOKEN ?? "") ||
      !/^-100[0-9]+$/.test(env.TELEGRAM_CHANNEL_ID ?? "")) return reply(503);
  const provided = encoder.encode(request.headers.get("authorization") ?? "");
  const expected = encoder.encode("Bearer " + env.MAS_HOOK_KEY);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return reply(401);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return reply(415);
  const reader = request.body?.getReader();
  if (!reader) return reply(400);
  const buffer = new Uint8Array(1024);
  let size = 0;
  let data;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > buffer.length) {
        await reader.cancel();
        return reply(413);
      }
      buffer.set(value, size);
      size += value.length;
    }
    data = JSON.parse(new TextDecoder().decode(buffer.subarray(0, size)));
  } catch {
    return reply(400);
  }
  if (data?.store !== "mas" || typeof data.incident !== "string" || !/^[0-9]{1,20}$/.test(data.incident) ||
      !components.has(data.component) || Object.keys(data).length !== 3) return reply(400);

  // Never forward an incident body, URL, account identifier, screenshot or arbitrary text.
  const text = [
    events.get(url.pathname) + " · Mohamed Ali Computer Store",
    components.get(data.component),
    "رقم الواقعة " + data.incident
  ].join("\n");
  try {
    const response = await send("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/sendMessage", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHANNEL_ID, text, protect_content: true })
    });
    return reply(response.ok && (await response.json()).ok === true ? 204 : 502);
  } catch {
    return reply(502);
  }
}

export default { fetch: (request, env) => relay(request, env) };
