import assert from "node:assert/strict";
import { test } from "node:test";
import { relay } from "./mas-telegram.mjs";

const env = { MAS_HOOK_KEY: "x".repeat(40), TELEGRAM_BOT_TOKEN: "0:" + "a".repeat(30), TELEGRAM_CHANNEL_ID: "-100123" };
const payload = { store: "mas", component: "backup", incident: "700" };
function make(path = "/started", body = payload, auth = "Bearer " + env.MAS_HOOK_KEY) {
  const json = JSON.stringify(body);
  return new Request("https://example.invalid" + path, {
    method: "POST", body: json,
    headers: { "Content-Type": "application/json", Authorization: auth, "Content-Length": String(Buffer.byteLength(json)) }
  });
}

test("no forwarding without valid store, component, event and authorization", async () => {
  let sent = 0;
  for (const [request, code] of [
    [make("/other"), 404], [make("/started", payload, "missing"), 401],
    [make("/started", { ...payload, email: "ignored@example.invalid" }), 400],
    [make("/started", { ...payload, store: "other" }), 400],
    [make("/started", { ...payload, component: "unknown" }), 400],
    [make("/started", { ...payload, incident: "x".repeat(1024) }), 413]
  ]) {
    assert.equal((await relay(request, env, () => sent++)).status, code);
  }
  assert.equal(sent, 0);
});

test("incident and recovery send only the fixed label and incident number to the configured channel", async () => {
  for (const [path, title] of [["/started", "تنبيه"], ["/resolved", "تم التعافي"]]) {
    const result = await relay(make(path), env, async (_, options) => {
      const body = JSON.parse(options.body);
      assert.equal(body.chat_id, env.TELEGRAM_CHANNEL_ID);
      assert.equal(body.text, title + " · Mohamed Ali Computer Store\nالنسخ الاحتياطي\nرقم الواقعة 700");
      assert.equal(options.redirect, "error");
      return Response.json({ ok: true });
    });
    assert.equal(result.status, 204);
  }
});

test("delivery errors never echo tokens or return success", async () => {
  const result = await relay(make(), env, async () => { throw Error("do not disclose"); });
  assert.equal(result.status, 502);
  assert.equal(await result.text(), "");
  assert.equal((await relay(make(), env, async () => Response.json({ ok: false }))).status, 502);
});
