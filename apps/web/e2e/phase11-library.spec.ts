import { expect, test } from "@playwright/test";
import { getJson } from "./support/api";
import { ar } from "./support/copy";
import { BASE_URL } from "./support/env";

test("a library photo can be cropped for a banner and cancelled without altering either record", async ({ page }) => {
  test.skip(process.env.E2E_ISOLATED_ROWS !== "1" || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
    "Adds an image to the disposable preview library.");
  const { requestToken } = await getJson<{ requestToken: string }>(page.request, "/api/v1/identity/antiforgery");
  const image = await page.request.get("/images/categories/motherboard-v2.png");
  expect(image.ok()).toBeTruthy();
  const name = "لوحة تجريبية";
  const media = await page.request.post("/api/v1/admin/media/assets", {
    headers: { "X-CSRF-TOKEN": requestToken },
    multipart: {
      image: { name: "board.png", mimeType: "image/png", buffer: await image.body() },
      titleAr: name, titleEn: "Test board", altAr: name, altEn: "Test board"
    }
  });
  expect(media.ok()).toBeTruthy();
  const writes: string[] = [];
  page.on("request", req => {
    if (/admin\/(media\/assets|content\/banners)/.test(req.url()) && req.method() !== "GET") writes.push(req.method());
  });
  const t = ar.admin.banners;
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/banners");
  await page.getByRole("button", { name: t.new, exact: true }).first().click();
  await page.getByLabel(t.fields.titleAr).fill(name);
  await page.getByRole("button", { name: ar.admin.media.pickBanner }).first().click();
  await page.getByRole("button", { name: new RegExp(name) }).first().click();
  await page.getByRole("button", { name: t.crop.applyAndUpload, exact: true }).click();
  await expect(page.getByText(t.stagedHint, { exact: true })).toBeVisible();
  await expect(page.getByLabel(t.fields.titleAr)).toHaveValue(name);
  await page.getByRole("button", { name: t.cancel, exact: true }).click();
  await expect(page.locator('img[src^="blob:"]')).toHaveCount(0);
  expect(writes).toEqual([]);
});
