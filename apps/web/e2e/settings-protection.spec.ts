import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

const endpoint = "/api/v1/admin/storefront/settings";

// A real owner save is covered by serial-delivery. Exercise the other forms without changing operational settings.
for (const section of ["controls", "payment", "backup"] as const) {
  test(`protected ${section} save forwards the step-up header only on retry`, async ({ page }) => {
    const settings = await (await page.request.get(endpoint)).json();
    const submissions: { confirmed: boolean; data: unknown }[] = [];
    const sample = "123456";
    await page.route("**/api/v1/identity/step-up/request", route => route.fulfill({ json: {} }));
    await page.route("**" + endpoint + "/" + section, route => {
      const request = route.request();
      const data = request.postDataJSON();
      const confirmed = request.headers()["x-step-up-code"] === sample;
      submissions.push({ confirmed, data });
      return confirmed
        ? route.fulfill({ json: { ...settings, [section]: data.value } })
        : route.fulfill({ status: 403, json: { title: "Confirmation required", status: 403, errors: { stepUpCode: ["Confirmation required"] } } });
    });
    await page.goto("/ar/admin/settings?section=" + section);
    if (section === "backup") {
      const hour = page.locator('input[name="hourCairo"]');
      await hour.fill(String((Number(await hour.inputValue()) + 1) % 24));
    } else if (section === "controls") {
      await page.locator('textarea[name="announcementText"]').fill("Local preview");
    } else {
      await page.getByRole("switch", { name: ar.admin.settings.payment.shippingUpfront }).press("Space");
    }
    await page.getByRole("button", { name: ar.admin.kit.saveBar.save, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: ar.account.stepUp.title });
    await dialog.getByRole("button", { name: ar.account.stepUp.send, exact: true }).click();
    await dialog.locator('input[name="stepUpCode"]').fill(sample);
    await dialog.getByRole("button", { name: ar.account.stepUp.confirm, exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(submissions.map(r => r.confirmed)).toEqual([false, true]);
    expect(submissions[1]?.data).toEqual(submissions[0]?.data);
    expect(submissions[1]?.data).not.toHaveProperty("stepUpCode");
  });
}
