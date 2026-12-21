import { expect, type Page } from "@playwright/test";
import { approve } from "./step-up";
import { ar } from "./copy";

const endpoint = "/api/v1/admin/storefront/settings";

export async function readPolicy(page: Page): Promise<boolean> {
  const response = await page.request.get(endpoint);
  expect(response.ok()).toBe(true);
  const value = (await response.json()).sales.requireSerialOrReasonOnDelivery;
  expect(typeof value).toBe("boolean");
  return value;
}

/** Operates the owner UI in a second browser, with no intercepted requests. */
export async function choosePolicy(page: Page, required: boolean) {
  await page.goto("/ar/admin/settings?section=sales");
  const copy = ar.admin.settings.sales;
  const group = page.getByRole("group", { name: copy.serialRule, exact: true });
  const target = group.getByRole("radio", { name: required ? copy.serialRequire : copy.serialWarn });
  await expect(group).toBeVisible();
  if (!await target.isChecked()) {
    const put = () => page.waitForResponse(r => r.request().method() === "PUT" && r.url().endsWith(endpoint + "/sales"), { timeout: 95_000 });
    const challenge = put();
    await group.getByText(required ? copy.serialRequire : copy.serialWarn, { exact: true }).click();
    await page.getByRole("button", { name: ar.admin.kit.saveBar.save, exact: true }).click();
    expect((await challenge).status()).toBe(403);
    const saved = put();
    await approve(page);
    const response = await saved;
    expect(response.status()).toBe(200);
    expect((await response.json()).sales.requireSerialOrReasonOnDelivery).toBe(required);
    await page.reload();
  }
  await expect(target).toBeChecked();
  expect(await readPolicy(page)).toBe(required);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}
