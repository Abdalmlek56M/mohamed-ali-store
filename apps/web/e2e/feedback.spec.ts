import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test("mobile feedback remains in the menu after the launch notice is dismissed", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar");
  const notice = page.getByRole("link", { name: ar.feedback.notice });
  await expect(notice).toBeVisible();
  await page.getByRole("button", { name: ar.feedback.dismiss }).click();
  await page.reload();
  await page.getByRole("button", { name: ar.ds.openMenu }).click();
  await expect(notice).toHaveCount(0);
  await page.getByRole("dialog").getByRole("link", { name: ar.site.footer.feedback }).click();
  const form = page.getByRole("form", { name: ar.feedback.label });
  await expect(form).toBeVisible();
  await expect(form.locator('[value="Support"]')).toBeChecked();
  await form.getByText(ar.feedback.kinds.Complaint, { exact: true }).click();
  await form.locator('[name="subject"]').fill("Test subject");
  await form.getByText(ar.feedback.kinds.Support, { exact: true }).click();
  await expect(form.locator('[name="subject"]')).toHaveCount(0);
  await form.getByText(ar.feedback.kinds.Suggestion, { exact: true }).click();
  await expect(form.locator('[name="subject"]')).toHaveValue("Test subject");
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(360);
});

for (const type of ["Support", "Complaint", "Suggestion"] as const) {
  test(`${type} gets a receipt and is searchable by its reference in the admin inbox`, async ({ page }) => {
    await page.goto("/ar/feedback");
    const form = page.getByRole("form", { name: ar.feedback.label });
    await form.getByText(ar.feedback.kinds[type], { exact: true }).click();
    const subject = type === "Support" ? null : `Feedback test subject ${type}`;
    if (subject) await form.getByLabel(ar.feedback.subject).fill(subject);
    await form.getByLabel(ar.feedback.reference).fill("ORD-0012");
    await form.getByRole("textbox", { name: ar.feedback.name, exact: true }).fill("Preview Test");
    await form.getByLabel(ar.feedback.phone).fill("01012345678");
    const message = `Local preview feedback QA ${type} ${Date.now()}`;
    await form.getByLabel(ar.feedback.message).fill(message);

    const sent = page.waitForResponse(r => r.url().endsWith("/api/v1/requests") && r.request().method() === "POST");
    await form.getByRole("button", { name: ar.feedback.submit }).click();
    const response = await sent;
    expect(response.status()).toBe(202);
    expect(response.request().postDataJSON()).toMatchObject({ type, source: "feedback", subject, itemCode: "ORD-0012", message });
    const { code } = await response.json();
    expect(code).toMatch(/^REQ-/);
    await expect(page.getByText(code, { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: ar.feedback.sent[type] })).toBeFocused();

    await page.goto("/ar/admin/requests");
    const filters = page.getByRole("group", { name: ar.admin.requests.tabsLabel });
    const typeFilter = filters.getByRole("button", { name: ar.admin.requests.types[type] });
    await typeFilter.click();
    await expect(typeFilter).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("searchbox", { name: ar.admin.requests.search }).fill(code.toLowerCase());
    const result = page.getByRole("button", { name: code, exact: true });
    await expect(result.filter({ visible: true })).toHaveCount(1);
    await result.filter({ visible: true }).click();
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    if (subject) await expect(page.getByText(subject, { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: ar.admin.requests.reply.title })).toBeVisible();
  });
}

test("a response without a tracking reference keeps the form open for retry", async ({ page }) => {
  await page.route("**/api/v1/requests", route => route.fulfill({ status: 202, json: { code: null } }));
  await page.goto("/ar/feedback");
  const form = page.getByRole("form", { name: ar.feedback.label });
  await form.getByRole("textbox", { name: ar.feedback.name, exact: true }).fill("Preview Test");
  await form.getByLabel(ar.feedback.phone).fill("01012345678");
  const message = "Feedback with an incomplete API receipt";
  await form.getByLabel(ar.feedback.message).fill(message);
  await form.getByRole("button", { name: ar.feedback.submit }).click();
  await expect(form.getByRole("alert")).toHaveText(ar.feedback.errors.failed);
  await expect(form.getByLabel(ar.feedback.message)).toHaveValue(message);
});
