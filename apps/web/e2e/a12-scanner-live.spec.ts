import { ar } from "./support/copy";
import { expect, test, type Page } from "@playwright/test";
import { encodeCode128Auto } from "../src/lib/barcode-code128";
import { postJson } from "./support/api";
import { BASE_URL, SIGNED_OUT } from "./support/env";

test.skip(process.env.A12_ISOLATED !== "1" || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
  "Disposable local preview only");

const code = "QA-2037";

async function setCamera(page: Page) {
  const barcode = encodeCode128Auto(code);
  if (!barcode) throw new Error("Expected a Code 128 barcode");
  // Substitute the camera source with real video frames. The scanner decodes the pixels normally.
  await page.addInitScript(({ bars, totalModules }) => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 360;
      canvas.height = 740;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas unavailable");
      const stream = canvas.captureStream(30);
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error("Canvas video track unavailable");

      const drawFrame = (now: number) => {
        if (track.readyState !== "live") return;
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        if (document.documentElement.dataset.qaShowBarcode === "true") {
          const moduleWidth = 3;
          const left = Math.round((canvas.width - totalModules * moduleWidth) / 2 + 10 * Math.sin(now / 250));
          const top = Math.round(canvas.height / 2 - 90 + 12 * Math.cos(now / 250));
          context.fillStyle = "#000";
          for (const bar of bars) {
            context.fillRect(left + bar.x * moduleWidth, top, bar.width * moduleWidth, 180);
          }
        }
        requestAnimationFrame(drawFrame);
      };

      requestAnimationFrame(drawFrame);
      return stream;
    };
  }, barcode);
}

test("the primary camera fills a single purchase line without a shutter press or a second charge", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await setCamera(page);
  await page.goto("/ar/admin/purchases/new");
  const lines = page.locator("[data-field=lines]");
  const serial = lines.locator("input[name=line0-serialNumber]");
  await lines.getByRole("button", { name: /باركود/ }).click();
  await expect.poll(() => page.locator("video").evaluateAll(videos =>
    videos.some(video => video instanceof HTMLVideoElement && video.readyState >= 2))).toBe(true);
  const elapsed = await page.evaluate(async expected => {
    const input = document.querySelector<HTMLInputElement>("input[name=line0-serialNumber]")!;
    const start = performance.now();
    document.documentElement.dataset.qaShowBarcode = "true";
    while (input.value !== expected && performance.now() - start < 5000) {
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    return Math.round(performance.now() - start);
  }, code);
  await expect(serial).toHaveValue(code);
  await expect(lines.locator("input[name$='-serialNumber']")).toHaveCount(1);
  await expect(page.locator("video")).toHaveCount(0);
  console.log("Live scan to purchase field (ms)", elapsed);
});

test("a paired phone sends a moving Code 128 barcode from live video automatically", async ({ browser, request }, testInfo) => {
  const phone = await browser.newContext({
    baseURL: BASE_URL, storageState: SIGNED_OUT, hasTouch: true, viewport: { width: 360, height: 740 }
  });
  let session: string | undefined;
  try {
    const path = "/api/v1/admin/scanner-sessions";
    const { token } = await postJson<{ token: string }>(request, path);
    const encodedToken = encodeURIComponent(token);
    session = path + "/" + encodedToken;
    const page = await phone.newPage();

    await setCamera(page);

    await page.goto("/ar/scan/" + encodedToken);
    await expect.poll(() => page.locator("video").evaluateAll((videos) =>
      videos.some((video) => video instanceof HTMLVideoElement && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA)
    )).toBe(true);

    const push = page.waitForResponse((response) => response.request().method() === "POST"
      && new URL(response.url()).pathname === `/api/v1/scanner-sessions/${encodedToken}/push`);
    const shownAt = performance.now();
    await page.evaluate(() => { document.documentElement.dataset.qaShowBarcode = "true"; });
    const response = await push;
    const elapsedMs = Math.round(performance.now() - shownAt);
    console.log("Live scan to push response (ms)", elapsedMs);
    await testInfo.attach("live-scanner-latency", {
      body: JSON.stringify({ revealToPushResponseMs: elapsedMs }),
      contentType: "application/json"
    });
    expect(response.ok()).toBe(true);
    expect(response.request().postDataJSON()).toEqual({ code });
    await expect(page.getByRole("status").filter({ hasText: code })).toBeVisible();

    // Keep the same label in view beyond the old 1.5s debounce interval.
    await page.waitForTimeout(2400);
    const events = await request.get(session + "/events?sinceSeq=0");
    expect(events.ok()).toBe(true);
    expect((await events.json()).events).toEqual([expect.objectContaining({ code })]);
    // A deliberate second presentation after clearing the view is a new scan.
    await page.evaluate(() => { document.documentElement.dataset.qaShowBarcode = "false"; });
    await page.waitForTimeout(2100);
    const next = page.waitForResponse((r) => r.request().method() === "POST"
      && new URL(r.url()).pathname === `/api/v1/scanner-sessions/${encodedToken}/push`, { timeout: 6000 });
    await page.evaluate(() => { document.documentElement.dataset.qaShowBarcode = "true"; });
    expect((await next).ok()).toBe(true);
    const again = await request.get(session + "/events?sinceSeq=0");
    expect((await again.json()).events).toEqual([expect.objectContaining({ code }), expect.objectContaining({ code })]);
  } finally {
    await phone.close();
    if (session) {
      const { requestToken } = await (await request.get("/api/v1/identity/antiforgery")).json();
      const closed = await request.delete(session, { headers: { "X-CSRF-TOKEN": requestToken } });
      expect(closed.ok()).toBe(true);
    }
  }
});

const copy = ar.fullScreenScanner;
async function openScanner(page: Page) {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("Denied", "NotAllowedError"); };
  });
  await page.goto("/ar/admin/purchases/new");
  const trigger = page.getByRole("button", { name: copy.scanLabel }).first();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: copy.dialogLabel });
  await expect(dialog).toBeVisible();
  return { trigger, dialog };
}

test("a phone camera fills the PC field once after a lost poll response", async ({ browser, page }) => {
  const { dialog } = await openScanner(page);
  let dropped = false;
  let closed = 0;
  page.on("request", req => {
    if (req.method() === "DELETE" && req.url().includes("/scanner-sessions/")) closed++;
  });
  await page.route("**/scanner-sessions/*/events?**", async route => {
    if (dropped) return route.continue();
    const response = await route.fetch();
    if (!(await response.json()).events.length) return route.fulfill({ response });
    dropped = true;
    await route.abort("connectionreset");
  });
  await dialog.getByRole("button", { name: copy.phoneQr }).click();
  const url = await dialog.locator("p[dir=ltr]").innerText();
  if (new URL(url).origin !== new URL(BASE_URL).origin) throw new Error("Unexpected pairing origin");
  const phone = await browser.newContext({ storageState: SIGNED_OUT, viewport: { width: 360, height: 760 } });
  try {
    const mobile = await phone.newPage();
    await setCamera(mobile);
    await mobile.goto(url);
    await mobile.evaluate(() => { document.documentElement.dataset.qaShowBarcode = "true"; });
    await expect(page.locator("[name=line0-serialNumber]")).toHaveValue(code, { timeout: 10000 });
    await expect(dialog).toHaveCount(0);
    expect(dropped).toBe(true);
    await expect.poll(() => closed).toBe(1);
    await expect(page.locator("input[name$='-serialNumber']")).toHaveCount(1);
  } finally {
    await phone.close();
  }
});

test("a revoked QR disappears, can be renewed, and closing restores keyboard focus", async ({ page }) => {
  const { dialog, trigger } = await openScanner(page);
  expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  await dialog.getByRole("button", { name: copy.phoneQr }).click();
  const link = dialog.locator("p[dir=ltr]");
  const old = await link.innerText();
  const token = new URL(old).pathname.split("/").pop()!;
  const { requestToken } = await (await page.request.get("/api/v1/identity/antiforgery")).json();
  const result = await page.request.delete("/api/v1/admin/scanner-sessions/" + encodeURIComponent(token),
    { headers: { "X-CSRF-TOKEN": requestToken } });
  expect(result.ok()).toBe(true);
  await expect(dialog.getByRole("alert")).toHaveText(copy.bridgeExpired);
  await expect(dialog.getByAltText(copy.pairQrAlt)).toHaveCount(0);
  await dialog.getByRole("button", { name: copy.newPair }).click();
  expect((await link.innerText()) !== old).toBe(true);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("laser keyboard input stays inside the scanner over the batch editor", async ({ page }) => {
  const { dialog } = await openScanner(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: ar.admin.purchases.lines.openBatch }).click();
  const batch = ar.admin.purchases.lines.batchEditor;
  await page.getByRole("button", { name: batch.camera }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.type("USB-3070");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: batch.title }).getByText("USB-3070", { exact: true })).toHaveCount(1);
});
