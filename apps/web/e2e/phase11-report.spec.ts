import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";
import { BASE_URL } from "./support/env";

test("the dashboard period feeds the authenticated business report and Arabic print preview", async ({ page }) => {
  test.skip(process.env.E2E_ISOLATED_ROWS !== "1" || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
    "Creates an audit entry in a disposable local preview.");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/ar/admin?period=today");
  const t = ar.admin.system.export;
  const panel = page.locator("#business-report");
  await expect(panel).toBeVisible();
  await panel.getByText(t.formats.xlsx, { exact: true }).first().click();
  await page.getByRole("option", { name: t.formats.pdf }).click();
  const response = page.waitForResponse(r => r.url().includes("/system/export/business-report?"));
  await panel.getByRole("button", { name: t.pdf.button }).click();
  const exportResult = await response;
  expect(exportResult.status()).toBe(200);
  const query = new URL(exportResult.url()).searchParams;
  expect(query.get("from")).toBeTruthy();
  expect(query.get("to")).toBe(query.get("from"));
  const preview = page.locator("[data-print-export]");
  await expect(preview).toBeVisible();
  await expect(preview.getByText(t.pdf.columns.storeNetResult, { exact: true }).first()).toBeVisible();
  await expect(preview.getByText(t.pdf.columns.grossSales, { exact: true }).first()).toBeVisible();
  await page.emulateMedia({ media: "print" });
  const output = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  expect(output.byteLength).toBeGreaterThan(10000);
  await page.emulateMedia({ media: "screen" });
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
});
