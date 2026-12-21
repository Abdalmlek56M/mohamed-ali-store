import { expect, test } from "@playwright/test";
import { getJson, postJson } from "./support/api";
import { ar, en } from "./support/copy";
import { BASE_URL, SIGNED_OUT } from "./support/env";
import { THEME_COOKIE } from "../src/lib/theme-script";
import { emptyBannerForm, formToBannerInput } from "../src/features/admin/banners/banner-rules";
import type { StoreBanner } from "../src/features/admin/banners/banners-api";

test("banner rows stay private until publish, respond to phone order and roll back", async ({ page, browser }) => {
  test.skip(process.env.E2E_ISOLATED_ROWS !== "1" || !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname),
    "Publishes and restores a layout on an isolated local preview.");
  const path = "/api/v1/admin/content/banners";
  const labels = ["شاشات الألعاب", "اللوحات الأم", "بطاقات الرسوميات"];
  const seeded = await getJson<StoreBanner[]>(page.request, path);
  const ids: string[] = [];
  for (const [i, name] of labels.entries()) {
    const existing = seeded.find(b => b.titleEn === "Row test " + i);
    const item = existing ?? await postJson<StoreBanner>(page.request, path, formToBannerInput({
      ...emptyBannerForm(i), titleAr: name, titleEn: "Row test " + i, placement: "strip", isActive: i !== 2
    }));
    ids.push(item.id);
    if (i === 2 && !item.imageStorageKey) {
      const { requestToken } = await getJson<{ requestToken: string }>(page.request, "/api/v1/identity/antiforgery");
      const photo = await page.request.get("/images/categories/gpu-v2.png");
      expect(photo.ok()).toBeTruthy();
      const upload = await page.request.put(path + "/" + item.id + "/image", {
        headers: { "X-CSRF-TOKEN": requestToken },
        multipart: { image: { name: "gpu.png", mimeType: "image/png", buffer: await photo.body() } }
      });
      expect(upload.ok()).toBeTruthy();
    }
  }
  const t = ar.admin.customizer;
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/customizer");
  await expect(btn(t.campaigns)).toBeVisible();
  await btn(t.campaigns).click();
  await expect(page.getByRole("heading", { name: ar.admin.banners.title, exact: true })).toBeVisible();
  await btn(t.tabs.homepage).click();
  const rows = page.locator("section").filter({ has: page.getByRole("heading", { name: t.rows.title, exact: true }) }).last();
  await expect(rows).toBeVisible();
  const remove = btn(t.rows.remove);
  await expect(rows.locator("button").first()).toBeVisible();
  while (await remove.count()) await remove.first().click();
  await btn(t.rows.add).click();
  await btn(t.rows.wideFirst).click();
  await rows.getByRole("combobox").first().selectOption(ids[0]!);
  await rows.getByRole("combobox").nth(1).selectOption(ids[1]!);
  await rows.getByText(t.rows.reverse, { exact: true }).click();
  await btn(t.rows.add).click();
  await expect(rows.getByRole("combobox").last()).toHaveValue(ids[2]!);
  await expect.poll(() => rows.locator("img").first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator("html")).toHaveJSProperty("scrollWidth", 360);
  await rows.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("mobile.png"), animations: "disabled" });
  const waitFor = (action: string) => page.waitForResponse(r => r.url().endsWith("/customizer/" + action) && r.request().method() !== "GET");
  const saved = waitFor("draft");
  await btn(t.actions.saveDraft).click();
  expect((await saved).ok()).toBeTruthy();
  await btn(t.showPreview).click();
  const embedded = page.frameLocator("iframe").locator("[data-banner-row]");
  await expect(embedded).toHaveCount(1, { timeout: 15000 });
  await expect(embedded).toHaveAttribute("data-banner-row", "wideFirst");
  await expect(page.locator("html")).toHaveJSProperty("scrollWidth", 360);
  await btn(t.editPage).click();
  const visitor = await browser.newPage({ storageState: SIGNED_OUT, viewport: { width: 360, height: 800 } });
  try {
    await visitor.goto(BASE_URL + "/ar");
    const live = visitor.locator("[data-banner-row]");
    await expect(live).toHaveCount(0);
    await expect(visitor.getByText(labels[2]!, { exact: true })).toHaveCount(0);
    const published = waitFor("publish");
    await btn(t.actions.publish).click();
    await btn(t.publishDialog.confirm).click();
    expect((await published).ok()).toBeTruthy();
    await visitor.reload();
    await expect(live).toHaveCount(1);
    const cards = live.locator(":scope > div");
    const positions = () => cards.evaluateAll(nodes => nodes.map(node => {
      const r = node.getBoundingClientRect();
      return { y: r.y, width: r.width };
    }));
    await expect(cards.first()).toContainText(labels[1]!);
    const mobile = await positions();
    expect(mobile[0]!.y).toBeLessThan(mobile[1]!.y);
    await visitor.setViewportSize({ width: 1440, height: 900 });
    await expect(cards.first()).toContainText(labels[0]!);
    const desktop = await positions();
    expect(desktop[0]!.width / desktop[1]!.width).toBeCloseTo(2, 1);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.context().addCookies([{ name: THEME_COOKIE, value: "dark", url: BASE_URL }]);
    await page.goto("/admin/customizer");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(embedded).toHaveCount(1, { timeout: 15000 });
    await expect(btn(en.admin.customizer.actions.history)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("desktop.png"), animations: "disabled" });
    await btn(en.admin.customizer.actions.history).click();
    await btn(en.admin.customizer.history.restore).first().click();
    const restored = waitFor("rollback");
    await btn(en.admin.customizer.history.restore).last().click();
    expect((await restored).ok()).toBeTruthy();
    await visitor.reload();
    await expect(live).toHaveCount(0);
  } finally {
    await visitor.close();
  }
});
