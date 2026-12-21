import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test("cropping a new banner preserves text and cancel never saves files or fields", async ({ page }) => {
  const t = ar.admin.banners;
  const writes: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/admin/content/banners") && !["GET", "HEAD", "OPTIONS"].includes(req.method())) writes.push(req.method());
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/banners");
  await page.getByRole("button", { name: t.new, exact: true }).first().click();
  const title = page.getByLabel(t.fields.titleAr);
  await title.fill("عرض تجريبي");
  const image = await page.screenshot();
  for (const device of [0, 1]) {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: t.uploadImage, exact: true }).first().click();
    await (await chooser).setFiles({ name: "sample.png", mimeType: "image/png", buffer: image });
    await page.getByRole("button", { name: t.crop.applyAndUpload, exact: true }).click();
    await expect(page.getByText(t.stagedHint, { exact: true })).toBeVisible();
    await expect(title).toHaveValue("عرض تجريبي");
    const preview = page.locator('img[src^="blob:"]').first();
    await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(device ? 1080 : 1920);
  }
  await page.getByRole("button", { name: t.cancel, exact: true }).click();
  await expect(title).toBeHidden();
  await page.getByRole("button", { name: t.new, exact: true }).first().click();
  await expect(title).toHaveValue("");
  await expect(page.locator('img[src^="blob:"]')).toHaveCount(0);
  expect(writes).toEqual([]);
});
