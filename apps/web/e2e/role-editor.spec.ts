import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test("role editor explains unusable codes before confirmation and keeps Arabic names", async ({ page }) => {
  const t = ar.admin.users.roleEditor;
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/users?view=roles&role=new");
  const name = page.locator('input[name="name"]');
  const code = page.locator('input[name="code"]');
  const create = page.getByRole("button", { name: t.create, exact: true });
  await name.fill("فريق المبيعات");
  await code.fill("cashIER");
  await expect(page.getByText(t.codeReserved, { exact: true })).toBeVisible();
  await expect(create).toBeDisabled();
  await code.fill("فريق");
  await expect(page.getByText(t.codeFormat, { exact: true })).toBeVisible();
  await expect(create).toBeDisabled();
  await code.fill("Sales.Team");
  await expect(create).toBeEnabled();
  await expect(name).toHaveValue("فريق المبيعات");
  await expect(code).toHaveAttribute("maxlength", "64");
  await expect(name).toHaveAttribute("maxlength", "128");
});

test("staff role previews show the change and never submit while exploring", async ({ page }) => {
  const t = ar.admin.users;
  let writes = 0;
  page.on("request", req => {
    if (req.method() === "PUT" && req.url().includes("/roles")) writes++;
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/users");
  const profile = page.locator('main a[href*="users/"]:visible').first();
  await profile.click();
  await page.getByRole("button", { name: t.profile.tabs.roles, exact: true }).click();
  const save = page.getByRole("button", { name: t.rolesCard.save, exact: true });
  await expect(save).toBeDisabled();
  const role = page.getByRole("checkbox", { name: t.builtInRoles.Tester });
  await role.click();
  await page.getByText(t.rolesCard.inspect, { exact: true }).click();
  await expect(page.getByText(t.rolesCard.grant, { exact: true }).first()).toBeVisible();
  await expect(save).toBeEnabled();
  await role.click();
  await expect(save).toBeDisabled();
  expect(writes).toBe(0);
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(360);
});
