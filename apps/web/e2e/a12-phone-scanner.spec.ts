import { expect, test } from "@playwright/test";
import { postJson } from "./support/api";
import { ar } from "./support/copy";
import { BASE_URL, SIGNED_OUT } from "./support/env";

test.skip(process.env.A12_ISOLATED !== "1" || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
  "Disposable local preview only");

test("a paired phone can send one manual scan after camera denial and detects revocation", async ({ browser, request }) => {
  const path = "/api/v1/admin/scanner-sessions";
  const { token } = await postJson<{ token: string }>(request, path);
  const phone = await browser.newContext({
    baseURL: BASE_URL, storageState: SIGNED_OUT, hasTouch: true, viewport: { width: 320, height: 660 }
  });
  const session = path + "/" + encodeURIComponent(token);
  const page = await phone.newPage();
  let revoked = false;
  const revoke = async () => {
    const { requestToken } = await (await request.get("/api/v1/identity/antiforgery")).json();
    const closed = await request.delete(session, { headers: { "X-CSRF-TOKEN": requestToken } });
    revoked = closed.ok();
    expect(revoked).toBe(true);
  };
  try {
    // Simulate only the device permission. The pairing and message queue use the real API.
    await page.addInitScript(() => {
      // The Windows WebKit runner may expose no MediaDevices object at all.
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
        getUserMedia: async () => { throw new DOMException("Denied", "NotAllowedError"); }
      } });
    });
    await page.goto("/ar/scan/" + encodeURIComponent(token));
    const copy = ar.fullScreenScanner;
    await expect(page.getByText(copy.permissionBlocked)).toBeVisible();
    await page.getByRole("button", { name: copy.laserOrType }).click();
    const input = page.getByRole("textbox", { name: copy.manualTitle });
    await input.fill("QA-PHONE-2037");
    await input.press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "QA-PHONE-2037" })).toBeVisible();
    await page.setViewportSize({ width: 740, height: 340 });
    await expect(input).toBeInViewport();
    const events = await request.get(session + "/events?sinceSeq=0");
    expect(events.ok()).toBe(true);
    expect((await events.json()).events).toEqual([expect.objectContaining({ code: "QA-PHONE-2037" })]);
    await revoke();
    await page.reload();
    await expect(page.getByRole("heading", { name: ar.remoteScanner.expiredTitle })).toBeVisible();
  } finally {
    await phone.close();
    if (!revoked) await revoke();
  }
});
