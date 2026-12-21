import { expect, test, type APIRequestContext } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { createReadStream } from "node:fs";
import { formatAmount, formatDateTimeFull, formatEgp } from "../src/lib/format";
import { getJson, postJson } from "./support/api";
import { ar } from "./support/copy";
import { BASE_URL } from "./support/env";
import { uniqueName, uniquePhone } from "./support/names";

const builderApi = "/api/v1/builder";
const assemblies = "/api/v1/admin/retail/assemblies";
const stock = "/api/v1/admin/retail/stock-items";
const purchasing = "/api/v1/admin/purchasing";

/** Preview seed items lack publication photos. Receive and publish a distinct test component. */
async function receiveQuotePart(api: APIRequestContext) {
  const slots = await getJson<Schemas["BuilderSlotView"][]>(api, `${builderApi}/slots`);
  const categoryId = slots.find(({ slot }) => slot === "CPU")?.categoryIds[0];
  if (!categoryId) throw new Error("The preview needs a CPU category enabled in the builder.");
  const modelName = uniqueName("Preview quote CPU");
  const seller = await postJson<Schemas["SellerView"]>(api, `${purchasing}/sellers`, {
    kind: "Company", name: modelName, phone: uniquePhone()
  });
  const purchase = await postJson<Schemas["PurchaseView"]>(api, `${purchasing}/purchases`, {
    sellerId: seller.id, kind: "Parts", paymentMethod: "Cash", payFromCash: false,
    lines: [{ modelName, condition: "New", categoryId, quantity: 1, unitCost: 1000, price: 1500 }]
  });
  const receipt = await postJson<Schemas["PurchaseReceived"]>(api, `${purchasing}/purchases/${purchase.id}/receive`, { rowVersion: purchase.rowVersion });
  const [item] = receipt.items.items;
  if (!item) throw new Error("The preview receipt must contain its test CPU.");
  const { requestToken } = await getJson<{ requestToken: string }>(api, "/api/v1/identity/antiforgery");
  for (const file of ["cpu-v2.png", "gpu-v2.png", "ram-v2.png"]) {
    const response = await api.post(`${stock}/${item.id}/photos`, {
      headers: { "X-CSRF-TOKEN": requestToken },
      multipart: { image: createReadStream(new URL(`../public/images/categories/${file}`, import.meta.url)) }
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
  return { ...item, categoryId, modelName };
}

async function updateBuild(api: APIRequestContext, path: string, data: object) {
  const { requestToken } = await getJson<{ requestToken: string }>(api, "/api/v1/identity/antiforgery");
  const response = await api.put(path, { data, headers: { "X-CSRF-TOKEN": requestToken } });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as Schemas["AssemblyView"];
}

test("PC builder sorts options and quotes a ready build with available stock", async ({ page, context }) => {
  test.skip(!["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Requires isolated local stock.");
  await context.addInitScript(() => {
    const canvasText: string[] = [];
    Object.defineProperty(window, "quoteCanvasText", { value: canvasText });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      canvasText.push(text);
      fillText.call(this, text, x, y, maxWidth);
    };
  });
  await page.goto("/ar/builder");
  await expect(page.getByRole("heading", { level: 1, name: ar.builder.title })).toBeVisible();

  await page.getByRole("button", { name: ar.builder.workspace.next.replace("{slot}", "معالج"), exact: true }).click();
  const sortSelect = page.getByRole("combobox", { name: ar.builder.options.sort.label });
  await expect(sortSelect).toBeVisible();
  await sortSelect.selectOption("priceAsc");
  await page.keyboard.press("Escape");

  const item = await receiveQuotePart(page.request);
  const title = "Preview quote fixture";
  const draft = await postJson<Schemas["AssemblyView"]>(page.request, assemblies, { name: title, unitIds: [] });
  const path = `${assemblies}/${draft.id}`;
  const display = await updateBuild(page.request, path, {
    name: title, publicTitleAr: title, publicTitleEn: title, usage: "Editing", sellMode: "Full",
    stockMode: "DisplayOnly", salePrice: 1500, rowVersion: draft.rowVersion
  });
  const linked = await updateBuild(page.request, `${path}/planned-parts`, {
    parts: [{ name: item.modelName, categoryId: item.categoryId, stockItemId: item.id }],
    rowVersion: display.rowVersion
  });
  const fixture = await postJson<Schemas["AssemblyView"]>(page.request, `${path}/publish`, { rowVersion: linked.rowVersion });
  try {
    const { evaluation, unmatched } = await getJson<Schemas["BuilderFromBuildView"]>(page.request, `${builderApi}/from-build/${fixture.code}`);
    expect(unmatched).toEqual([]);
    expect(evaluation.canOrder).toBe(true);
    const [part] = evaluation.parts;
    if (!part || evaluation.parts.length !== 1) throw new Error("The linked CPU must be the only builder selection.");
    await page.goto("/ar/builder");
    const quickStart = page.getByRole("group", { name: ar.builder.quickStart.label });
    await quickStart.getByRole("link", { name: ar.builder.quickStart.Editing, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`parts=${part.item.code}$`));

    const mobileSummary = page.getByRole("button", { name: new RegExp(ar.builder.summary.viewSummary) });
    if (page.viewportSize()!.width < 1024) await mobileSummary.click();
    const quoteLink = page.getByRole("link", { name: ar.builder.actions.quote });
    await expect(quoteLink).toBeVisible();
    const responsePromise = context.waitForEvent("response", response =>
      response.url().endsWith(`${builderApi}/quote`) && response.request().method() === "POST");
    const [quotePage] = await Promise.all([page.waitForEvent("popup"), quoteLink.click()]);
    const response = await responsePromise;
    expect(response.ok()).toBe(true);
    await quotePage.setViewportSize({ width: 360, height: 800 });
    const { quote } = (await response.json()) as Schemas["QuoteDocument"];
    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0]).toMatchObject({ code: part.item.code, quantity: 1, unitPrice: part.unitPrice, lineTotal: part.lineTotal });
    expect(quote.total).toBe(evaluation.total);
    const pricedOn = ar.builder.quote.pricedOn.replace("{date}", formatDateTimeFull(quote.pricedAtUtc, "ar"));
    const time = quotePage.locator("article time");
    await expect(time).toHaveAttribute("datetime", quote.pricedAtUtc);
    await expect(time).toHaveText(pricedOn);
    const linePrice = quotePage.locator("tbody").getByText(formatAmount(quote.total), { exact: true });
    await expect(linePrice).toBeVisible();
    await expect(quotePage.getByText(ar.builder.quote.validity)).toBeVisible();

    const [image] = await Promise.all([
      quotePage.waitForEvent("download"),
      quotePage.getByRole("button", { name: ar.builder.quote.downloadPng }).click()
    ]);
    expect(await image.failure()).toBeNull();
    expect(image.suggestedFilename()).toBe("mohamed-ali-quote.png");
    expect(await quotePage.evaluate(() => Reflect.get(window, "quoteCanvasText"))).toEqual(expect.arrayContaining([
      pricedOn, ar.builder.quote.validity, formatEgp(quote.total, "ar")
    ]));

    await quotePage.setViewportSize({ width: 1440, height: 1000 });
    await quotePage.emulateMedia({ media: "print" });
    await expect(time).toBeVisible();
    await expect(time).toHaveText(pricedOn);
    await expect(linePrice).toBeVisible();
    await expect(quotePage.getByText(ar.builder.quote.validity)).toBeVisible();
    await expect(quotePage.getByRole("button", { name: ar.builder.quote.print })).toBeHidden();
    await quotePage.close();

    await page.goto("/ar/builds");
    await expect(page.getByRole("heading", { level: 1, name: ar.builds.title })).toBeVisible();
    await page.locator(`article a[href="/ar/builds/${fixture.code}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/builds/${fixture.code}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  } finally {
    await postJson(page.request, `${path}/unpublish`, { rowVersion: fixture.rowVersion });
    await postJson(page.request, `${stock}/visibility`, { ids: [item.id], hidden: true });
  }
});

test("ready build with unmatched components warns and the quote blocks unavailable parts", async ({ page }) => {
  await page.goto("/ar/builder");
  const quickStart = page.getByRole("group", { name: ar.builder.quickStart.label });
  await quickStart.getByRole("link", { name: ar.builder.quickStart.Gaming, exact: true }).click();
  await expect(page.getByText(ar.builder.unmatched)).toBeVisible();

  const missing = "MA-999999999";
  await page.goto(`/ar/builder/quote?parts=${missing}`);
  await expect(page.getByText(ar.builder.quote.unavailable)).toBeVisible();
  await expect(page.getByRole("link", { name: ar.builder.quote.backToBuilder })).toHaveAttribute("href", `/ar/builder?parts=${missing}`);
  await expect(page.getByRole("button", { name: ar.builder.quote.print })).toHaveCount(0);
  await expect(page.getByRole("button", { name: ar.builder.quote.downloadPng })).toHaveCount(0);
});

test("tablet 768x1024 keeps the PC builder summary bar reachable at initial scroll", async ({ page }) => {
  test.skip(!["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Requires isolated local stock.");
  await page.setViewportSize({ width: 768, height: 1024 });
  const item = await receiveQuotePart(page.request);
  try {
    await page.goto(`/ar/builder?parts=${item.code}`);

    const summaryButton = page.getByRole("button", { name: new RegExp(ar.builder.summary.viewSummary) });
    await expect(summaryButton).toBeVisible();
    await summaryButton.click();
    await expect(page.getByRole("dialog")).toBeVisible();
  } finally {
    await postJson(page.request, `${stock}/visibility`, { ids: [item.id], hidden: true });
  }
});

test("standalone cashier screen switches between POS, pickup hand-over, and order lookup", async ({ page }) => {
  await page.goto("/ar/cashier");
  await expect(page.getByRole("tab", { name: new RegExp("^" + ar.cashier.tabs.pos) })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("searchbox", { name: ar.admin.pos.picker.search })).toBeVisible();

  await page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.pickup) }).click();
  await expect(page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.pickup) })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.lookup) }).click();
  await expect(page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.lookup) })).toHaveAttribute("aria-selected", "true");
});

test("a failed price preview blocks selling and the cashier can recover without losing a draft", async ({ page }) => {
  // This test covers the simultaneous picker and confirmation panel in the desktop layout.
  await page.setViewportSize({ width: 1440, height: 900 });
  const pos = ar.admin.pos;
  const preview = "**/api/v1/admin/retail/pos/preview";
  await page.route(preview, (route) => route.abort());
  await page.goto("/ar/cashier");
  await page.getByRole("button", { name: pos.picker.add, exact: true }).first().click();
  const retry = page.getByRole("button", { name: ar.admin.kit.retry, exact: true });
  await expect(retry).toBeVisible();
  const confirm = page.getByRole("button", { name: pos.summary.confirm }).first();
  await expect(confirm).toBeDisabled();
  await page.unroute(preview);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route(preview, route => route.fulfill({ json: { lines: [], total: 50 } }));
  const partial = page.waitForResponse(response => response.url().endsWith("/pos/preview"));
  await retry.click();
  await partial;
  await expect(retry).toBeVisible();
  await expect(confirm).toBeDisabled();
  expect(errors).toEqual([]);
  await page.unroute(preview);
  await retry.click();
  await expect(confirm).toBeEnabled();

  const name = page.getByLabel(pos.customer.name, { exact: true });
  await name.fill("عميل تجريبي");
  await page.getByRole("button", { name: pos.recent, exact: true }).click();
  await expect(page.getByRole("tab", { name: new RegExp(ar.cashier.tabs.lookup) })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: new RegExp("^" + ar.cashier.tabs.pos) }).click();
  await expect(name).toHaveValue("عميل تجريبي");
  await expect(confirm).toBeEnabled();
});
