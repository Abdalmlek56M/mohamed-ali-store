import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test("the embedded storefront actually renders at each selected width and language", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/ar/admin/customizer");
  const preview = ar.admin.customizer.preview;
  const frame = page.frameLocator("iframe[title='" + preview.frameTitle + "']");
  for (const [name, width] of [[preview.desktop, 1440], [preview.tablet, 768], [preview.mobile, 375]] as const) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(frame.locator("main")).toBeVisible();
    await expect.poll(() => frame.locator("html").evaluate(() => window.innerWidth)).toBe(width);
  }
  await page.getByRole("button", { name: "en", exact: true }).click();
  await expect(frame.locator("html")).toHaveAttribute("lang", "en");
  await expect(frame.locator("main")).toBeVisible();
});
