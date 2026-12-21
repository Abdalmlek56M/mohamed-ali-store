import { expect, test } from "@playwright/test";
import { ar } from "./support/copy";

test("offer picker pages stock and searches published products without downloading the catalog", async ({ page }) => {
  const t = ar.admin.offers;
  const calls: URL[] = [];
  page.on("request", (request) => calls.push(new URL(request.url())));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/offers");
  await page.getByRole("button", { name: t.new, exact: true }).click();
  const picker = page.getByRole("group", { name: t.items.chooseSource });
  await expect(picker).toBeVisible();
  await page.getByRole("navigation", { name: ar.admin.kit.pager.label }).getByRole("button", { name: "2", exact: true }).click();
  await expect.poll(() => calls.some(u => u.pathname.endsWith("/stock-items") && u.searchParams.get("page") === "2")).toBe(true);
  expect(calls.some(u => u.pathname.endsWith("/catalog/products/paged"))).toBe(false);
  await page.route("**/admin/catalog/products/paged?*", route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await picker.getByRole("button", { name: t.items.sources.Product }).click();
  await page.getByRole("button", { name: t.items.retry }).click();
  const search = page.locator('input[name="productSearch"]');
  await search.fill("Ryzen");
  const row = page.getByRole("button", { name: /Ryzen/i }).first();
  await expect(row).toBeVisible();
  expect(calls.some(u => u.pathname.endsWith("/catalog/products/paged") && u.searchParams.get("search") === "Ryzen"
    && u.searchParams.get("status") === "Published" && u.searchParams.get("page") === "1")).toBe(true);
  await row.click();
  await expect(page.getByText(t.items.bulk, { exact: true })).toBeVisible();
  await expect(row).toHaveCount(0);
  expect(calls.some(u => u.pathname.endsWith("/catalog/products"))).toBe(false);
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(360);
});

for (const section of ["categories", "brands"] as const) {
  test(`${section} keeps the draft and the latest version after image upload and removal`, async ({ page }) => {
    const brand = section === "brands";
    const path = brand ? "/logo" : "/image";
    const copy = brand ? ar.admin.brands.logo : ar.admin.categories.image;
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/ar/admin/" + section);
    await page.getByRole("button", { name: brand ? /^ADATA$/ : /معالجات/ }).first().click();
    await expect(page.locator('input[name="slug"]')).toHaveAttribute("maxlength", "160");
    await expect(page.getByText(copy.upload, { exact: true })).toBeVisible();
    const field = page.locator('input[name="name"]');
    const name = await field.inputValue();
    await field.fill(name + " draft");
    const response = (method: string) => page.waitForResponse(r => r.url().endsWith(path) && r.request().method() === method);
    const uploaded = response("POST");
    await page.locator('input[type="file"]').setInputFiles({
      name: "preview.png", mimeType: "image/png", buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 240, height: 240 } })
    });
    expect((await uploaded).ok()).toBe(true);
    await page.getByRole("button", { name: copy.remove, exact: true }).click();
    await expect(field).toHaveValue(name + " draft");
    const removed = response("DELETE");
    await page.getByRole("dialog").getByRole("button", { name: copy.remove, exact: true }).click();
    const latest = await (await removed).json();
    await expect(page.getByText(copy.upload, { exact: true })).toBeVisible();
    await expect(field).toHaveValue(name + " draft");
    await field.fill(name);
    const saved = page.waitForResponse(r => r.request().method() === "PUT" && r.url().endsWith("/" + latest.id));
    await page.locator('form:has(input[name="slug"]) button[type="submit"]').click();
    const final = await saved;
    expect(final.request().postDataJSON().rowVersion).toBe(latest.rowVersion);
    expect(final.ok()).toBe(true);
  });
}

test("media library uploads, uses the replacement key and protects a stale edit across two tabs", async ({ page, context }) => {
  const t = ar.admin.media;
  const title = "QA-" + Date.now();
  const button = (name: string) => page.getByRole("button", { name, exact: true }).last();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/customizer");
  await button(t.title).click();
  await button(t.new).click();
  const image = async (width: number) => page.locator('dialog[open] input[type="file"]').setInputFiles({
    name: "content.png", mimeType: "image/png",
    buffer: await page.screenshot({ clip: { x: 0, y: 0, width, height: 180 } })
  });
  await image(280);
  await page.locator('[name="titleEn"]').fill(title);
  await expect(button(t.save)).toBeDisabled();
  await page.locator('[name="altAr"]').fill(title);
  await page.locator('[name="tags"]').fill("GPU، CPU");
  await button(t.save).click();
  const editor = page.getByRole("dialog", { name: t.edit, exact: true });
  await expect(editor.getByText(t.unused)).toBeVisible();
  const preview = editor.getByRole("img");
  await expect(preview).toHaveAttribute("src", /catalog\/media\//);
  const oldKey = await preview.getAttribute("src");
  await image(240);
  const replace = page.waitForResponse(response => response.url().includes("/replace?"));
  await button(t.replace).click();
  const replacement = await (await replace).json();
  await expect(preview).toHaveAttribute("src", "/api/v1/catalog/media/" + replacement.storageKey);
  expect(await preview.getAttribute("src")).not.toBe(oldKey);
  await expect.poll(() => preview.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const other = await context.newPage();
  await other.goto("/ar/admin/customizer");
  await other.getByRole("button", { name: t.title, exact: true }).click();
  await other.getByRole("button", { name: new RegExp(title) }).first().click();
  await other.locator('input[name="captionEn"]').fill("Second tab");
  await other.getByRole("button", { name: t.save, exact: true }).click();
  await expect(other.getByText(t.saved, { exact: true })).toBeVisible();
  await other.close();
  const caption = editor.locator('input[name="captionEn"]');
  await caption.fill("First tab");
  const conflict = page.waitForResponse(r => r.request().method() === "PUT" && r.url().includes("/media/assets/"));
  await button(t.save).click();
  expect((await conflict).status()).toBe(409);
  await expect(editor.getByText(t.conflict)).toBeVisible();
  await expect(caption).toHaveValue("First tab");
  await expect(caption).toHaveAttribute("readonly", "");
  await expect(caption).toBeEnabled();
  await expect(button(t.save)).toBeDisabled();
  await page.keyboard.press("Escape");
  await button(t.discard).click();
  await page.locator('[name="mediaSearch"]').fill(title);
  await page.getByRole("button", { name: new RegExp(title) }).first().click();
  await expect(caption).toHaveValue("Second tab");
  await button(t.trash).click();
  await page.getByRole("dialog", { name: t.trashTitle }).getByRole("button", { name: t.trash }).click();
  await expect(editor).toHaveCount(0);
  await page.locator('[name="mediaSearch"]').fill(title);
  await expect(page.getByText(t.noResults)).toBeVisible();
});

test("custom role narrows media and offer actions to the granted permissions", async ({ page }) => {
  const t = ar.admin.offers;
  const calls: string[] = [];
  page.on("request", request => calls.push(new URL(request.url()).pathname));
  const permissions = ["System.StoreSettings", "Catalog.View"];
  await page.route("**/api/v1/identity/me", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), permissions } });
  });
  await page.goto("/ar/admin/customizer");
  await expect(page.getByRole("button", { name: ar.admin.customizer.actions.history })).toBeVisible();
  await expect(page.getByRole("button", { name: ar.admin.media.title })).toHaveCount(0);
  await page.goto("/ar/admin/offers");
  await page.getByRole("button", { name: t.new, exact: true }).click();
  const group = page.getByRole("group", { name: t.items.chooseSource });
  await expect(group.getByRole("button")).toHaveCount(1);
  await expect(group.getByRole("button", { name: t.items.sources.Product })).toBeVisible();
  await expect.poll(() => calls.some(path => path.endsWith("/products/paged"))).toBe(true);
  permissions.pop();
  await page.reload();
  await page.getByRole("button", { name: t.new, exact: true }).click();
  await expect(page.getByText(t.items.noAccess)).toBeVisible();
  expect(calls.filter(path => /\/(stock-items|assemblies|media\/assets)$/.test(path))).toEqual([]);
});
