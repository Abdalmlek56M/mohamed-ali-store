import { expect, test, type APIRequestContext } from "@playwright/test";
import type { Schemas } from "@mas/api-client";
import { getJson, newApi, postJson } from "./support/api";
import { ar } from "./support/copy";
import { BASE_URL, SIGNED_OUT } from "./support/env";
import { uniqueEmail, uniquePhone } from "./support/names";
import { signIn } from "./support/sign-in";
import { approve } from "./support/step-up";

// Uses disposable fixtures documented in docs/delivery-checkpoint.md. Never run as part of shared seed flows.
test.skip(process.env.P05_ISOLATED !== "1" || !process.env.E2E_PREVIEW_KEY ||
  !["localhost", "127.0.0.1"].includes(new URL(BASE_URL).hostname), "Isolated Phase 05 preview only");
const draftId = process.env.P05_DRAFT;
const offers = "/api/v1/admin/content/offers";
const orders = "/api/v1/admin/retail/orders";
const gpu = "MA-0007";
type Offer = Schemas["OfferView"];
type Order = Schemas["OrderView"];

async function order(guest: APIRequestContext, items: { code: string; quantity: number; priceOption: string }[], expectedSubtotal: number) {
  return postJson<Schemas["CustomerOrderView"]>(guest, "/api/v1/orders", {
    customer: { name: "Preview customer", phone: uniquePhone(), phoneHasWhatsApp: true },
    fulfillmentMethod: "Pickup", paymentMethod: "CashOnDelivery", termsAccepted: true,
    expectedSubtotal, items
  });
}

async function restock(api: APIRequestContext, stockId: string) {
  await postJson(api, "/api/v1/admin/retail/stock-items/" + stockId + "/restock",
    { quantity: 1, unitCost: 18500, source: "Phase 05 isolated preview" });
}

test("a custom offers editor with cost visibility still needs the owner for a loss review", async ({ page, request, browser }) => {
  test.skip(!draftId, "Needs the bounded GPU offer as a template");
  test.setTimeout(210000);
  const source = (await getJson<Offer[]>(request, offers)).find(x => x.id === draftId)!;
  const role = "Offers" + Date.now();
  const email = uniqueEmail("editor");
  const draft = await postJson<Offer>(request, offers, {
    titleAr: "عرض مراجعة الصلاحيات", titleEn: role, endsAtUtc: source.endsAtUtc,
    allowBelowCostDraft: true, priority: 0,
    items: source.items.map(({ productId, offerPrice }) => ({ productId, offerPrice }))
  });
  expect(draft.status).toBe("Draft");
  expect(draft.endsAtUtc).toBeTruthy();
  const users = ar.admin.users;
  await page.goto("/ar/admin/users?view=roles&role=new");
  await page.locator('input[name="name"]').fill(role);
  await page.locator('input[name="code"]').fill(role);
  for (const name of [/System\.StoreSettings/, /Inventory\.ViewCosts/]) {
    await page.getByRole("checkbox", { name }).check();
  }
  await page.getByRole("button", { name: users.roleEditor.create, exact: true }).click();
  await approve(page);
  await page.goto("/ar/admin/users");
  await page.getByRole("button", { name: users.invite.open, exact: true }).click();
  const invite = page.getByRole("dialog", { name: users.invite.title });
  await invite.getByLabel(users.invite.fullName, { exact: true }).fill("QA Editor");
  await invite.getByLabel(users.invite.email, { exact: true }).fill(email);
  await invite.getByRole("checkbox", { name: new RegExp(role) }).check();
  await invite.getByRole("button", { name: users.invite.submit, exact: true }).click();
  await approve(page);
  await expect(page).toHaveURL(/\/admin\/users\/[0-9a-f-]{36}$/);
  const context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 360, height: 800 }, storageState: SIGNED_OUT });
  const inbox = await newApi();
  try {
    const editor = await context.newPage();
    await signIn(editor, inbox, email, "/admin/offers");
    await expect(editor).toHaveURL(url => url.pathname.endsWith("/admin/offers"));
    await editor.goto("/ar/admin/offers?id=" + draft.id);
    await expect(editor.locator('input[name="titleEn"]')).toHaveValue(role);
    for (const name of [ar.admin.offers.loss.preview, ar.admin.offers.loss.approve]) {
      await expect(editor.getByRole("button", { name, exact: true })).toHaveCount(0);
    }
    expect((await editor.request.get(offers + "/" + draft.id + "/below-cost-preview")).status()).toBe(403);
  } finally {
    await inbox.dispose();
    await context.close();
  }
});

test("a real restock invalidates consent before approval and requires a new preview", async ({ page, request }) => {
  test.setTimeout(210000);
  test.skip(!draftId || !process.env.P05_STOCK, "Needs a bounded GPU draft and stock id");
  const t = ar.admin.offers;
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/offers?id=" + draftId);
  const preview = page.waitForResponse("**/below-cost-preview");
  await button(t.loss.preview).click();
  const first = await (await preview).json();
  expect(first.scopeHash).toBeTruthy();
  await restock(request, process.env.P05_STOCK!);
  const reason = page.getByLabel(t.loss.reason);
  const attempt = async () => {
    await reason.fill("تصفية تجريبية معزولة");
    const response = page.waitForResponse("**/approve-below-cost", { timeout: 110000 });
    await button(t.loss.approve).click();
    await approve(page);
    return response;
  };
  const recheck = page.waitForResponse("**/below-cost-preview", { timeout: 110000 });
  const failure = await attempt();
  expect(failure.status()).toBe(409);
  expect((await failure.json()).code).toBe("BELOW_COST_SCOPE_CHANGED");
  const fresh = await (await recheck).json();
  expect(fresh.scopeHash).not.toBe(first.scopeHash);
  expect(fresh.totalAffectedUnits).toBe(first.totalAffectedUnits + 1);
  await expect(page.getByText(t.loss.reviewChanged)).toBeVisible();
  await expect(reason).toHaveValue("");
  await expect(button(t.actions.publish)).toBeDisabled();
  const success = await attempt();
  expect(success.status()).toBe(200);
  expect(success.request().postDataJSON().scopeHash).toBe(fresh.scopeHash);
  await expect(button(t.actions.publish)).toBeEnabled();
  const publish = page.waitForResponse("**/publish");
  await button(t.actions.publish).click();
  expect((await publish).status()).toBe(200);
  expect((await getJson<Offer[]>(request, offers)).find(x => x.id === draftId)?.status).toBe("Published");
});

test("real online confirmation keeps the price and shows affected items until an eligible unit returns", async ({ page, request }) => {
  test.skip(!draftId || !process.env.P05_STOCK, "Needs the published GPU offer");
  const offer = (await getJson<Offer[]>(request, offers)).find(x => x.id === draftId);
  expect(offer?.status).toBe("Published");
  const available = async () => (await getJson<Schemas["StockItemAdminView"]>(request,
    "/api/v1/admin/retail/stock-items/" + process.env.P05_STOCK)).availableCount;
  // The isolated fixture starts with two available GPUs and adds one during review.
  const covered = 3;
  if (await available() === covered) await restock(request, process.env.P05_STOCK!);
  expect(await available()).toBe(covered + 1);
  const guest = await newApi();
  const place = (quantity: number) => order(guest, [{ code: gpu, quantity, priceOption: "Alone" }], 17000 * quantity);
  const first = await place(covered);
  const second = await place(1);
  await guest.dispose();
  const confirm = (id: string, status: string, rowVersion: number) => postJson<Order>(request, orders + "/" + id + "/status",
    { status, rowVersion, notes: "اختبار الحجز المؤقت" });
  const held = await confirm(first.id, "Confirmed", 1);
  expect(await available()).toBe(1);

  const t = ar.admin.orders;
  const detail = orders + "/" + second.id;
  const read = () => getJson<Schemas["AdminOrderDetailView"]>(request, detail);
  const before = await read();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/admin/orders?id=" + second.id);
  const button = page.getByRole("button", { name: t.actions.next.Confirmed, exact: true });
  const note = page.locator("form").filter({ has: button }).getByLabel(t.actions.noteLabel, { exact: true });
  const marker = "مراجعة التوفر";
  await note.fill(marker);
  const writes: string[] = [];
  page.on("request", r => { if (r.url().endsWith(detail + "/status")) writes.push(r.method()); });
  const result = page.waitForResponse("**" + detail + "/status");
  const reloaded = page.waitForResponse("**" + detail);
  await button.click();
  const conflict = await result;
  expect(conflict.status()).toBe(409);
  const problem = await conflict.json();
  expect(problem.code).toBe("ORDER_CONFIRMATION_COST_CONFLICT");
  expect(problem.orderItemIds).toContain(before.order.items[0]!.id);
  expect(JSON.stringify(problem)).not.toContain("18500");
  expect((await reloaded).status()).toBe(200);
  await expect(page.getByText(t.detail.priceConflict)).toBeVisible();
  await expect(note).toHaveValue(marker);
  const revised = marker + " قبل التأكيد";
  await note.fill(revised);
  await page.getByRole("button", { name: t.detail.reviewItems }).click();
  await expect(page.getByText(t.detail.items.priceReview)).toBeVisible();
  const after = await read();
  expect(after.order.status).toBe("New");
  expect(after.order.rowVersion).toBe(before.order.rowVersion);
  expect(after.order.subtotal).toBe(17000);
  expect(after.units).toEqual(before.units);
  expect(await available()).toBe(1);
  expect(writes).toEqual(["POST"]);
  await confirm(first.id, "Cancelled", held.rowVersion);
  await page.getByRole("tab", { name: t.detail.tabs.actions }).click();
  await expect(note).toHaveValue(revised);
  const retry = page.waitForResponse("**" + detail + "/status");
  await button.click();
  const retried = await retry;
  expect(retried.status()).toBe(200);
  expect(retried.request().postDataJSON().notes).toBe(revised);
  await expect(page.getByText(t.detail.priceConflict)).toHaveCount(0);
  expect((await read()).order.status).toBe("Confirmed");
  expect(writes).toEqual(["POST", "POST"]);
});

test.describe("guest pricing with the isolated catalog", () => {
  test.use({ storageState: SIGNED_OUT });

  test("mixed-unit RAM uses the same total in the builder, quote, cart and guest order", async ({ page, request }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const code = "MA-0015";
    const check = page.waitForResponse("**/api/v1/builder/check");
    await page.goto("/ar/builder?parts=" + code + ":2");
    const evaluation = await (await check).json();
    expect(evaluation.total).toBe(2400);
    expect(evaluation.parts[0].unitPrice).toBe(1200);
    await page.getByRole("button", { name: ar.builder.workspace.list, exact: true }).click();
    const photo = page.locator("#builder-slot-RAM img").first();
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate(el => el instanceof HTMLImageElement && el.naturalWidth > 0)).toBe(true);
    await expect(page.getByText("2,400", { exact: true }).filter({ visible: true })).toHaveCount(2);
    const cart = page.waitForResponse("**/api/v1/store/cart/evaluate");
    await page.getByRole("button", { name: ar.builder.actions.addAllShort, exact: true }).click();
    const view = await (await cart).json();
    expect(view.subtotal).toBe(2400);
    expect(view.lines[0].quantity).toBe(2);
    await expect(page.getByRole("dialog").getByText("2,400", { exact: true }).first()).toBeVisible();
    const quote = page.waitForResponse("**/api/v1/builder/quote");
    await page.goto("/ar/builder/quote?parts=" + code + ":2");
    expect((await (await quote).json()).quote.total).toBe(2400);
    await expect(page.locator("[data-print-document]").getByText("2,400", { exact: true })).toHaveCount(2);
    const placed = await order(request, [{ code, quantity: 2, priceOption: "Alone" }], 2400);
    expect(placed.subtotal).toBe(2400);
    expect(placed.status).toBe("New");
  });

  test("stock cap plus a single qualifying board preserves both notices and checkout totals", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const fixture = [
      { code: "MA-0012", modelName: "B550", unitPrice: 4200, priceOption: "Alone", quantity: 1 },
      { code: "MA-0016", modelName: "DDR5", unitPrice: 4850, priceOption: "WithBoard", quantity: 4 }
    ];
    await page.addInitScript(lines => {
      if (!localStorage.getItem("mas.cart.v1")) localStorage.setItem("mas.cart.v1", JSON.stringify(lines.map(line => ({
        ...line, kind: "Item", condition: "New", thumbnailStorageKey: null, warrantyLabel: null, maxQuantity: 4
      }))));
    }, fixture);
    const evaluation = page.waitForResponse("**/api/v1/store/cart/evaluate");
    await page.goto("/ar/cart");
    const view: Schemas["CartEvaluationView"] = await (await evaluation).json();
    const ram = view.lines.filter(row => row.code === "MA-0016");
    expect(ram.reduce((sum, row) => sum + row.requestedQuantity, 0)).toBe(4);
    expect(ram.map(row => [row.quantity, row.unitPrice, row.priceOption])).toEqual([[1, 4850, "WithBoard"], [2, 5000, "Alone"]]);
    expect(ram.flatMap(row => row.reasons)).toEqual(expect.arrayContaining(["QuantityReduced", "WithBoardConditionLost"]));
    expect(view.subtotal).toBe(19050);
    const reduced = ar.cart.quantityReduced.replace("{original}", "4").replace("{quantity}", "3");
    const warning = page.getByRole("alert").filter({ hasText: ar.cart.boardLost });
    await expect(warning).toContainText(reduced);
    const checkout = page.waitForResponse("**/api/v1/store/cart/evaluate");
    await page.getByRole("link", { name: ar.cart.checkout, exact: true }).click();
    const final: Schemas["CartEvaluationView"] = await (await checkout).json();
    expect(final.subtotal).toBe(view.subtotal);
    await expect(warning).toContainText(reduced);
    const t = ar.checkout;
    await page.getByRole("textbox", { name: t.customer.name, exact: true }).fill("عميل اختبار");
    await page.getByRole("textbox", { name: t.customer.phone, exact: true }).fill(uniquePhone());
    await expect(page.getByRole("textbox", { name: t.customer.email, exact: true })).toHaveValue("");
    await page.getByRole("button", { name: t.wizard.continueDelivery }).click();
    await page.locator('label:has(input[value="Pickup"])').click();
    await expect(page.locator('input[value="Pickup"]')).toBeChecked();
    await page.getByRole("button", { name: t.wizard.continuePayment }).click();
    await page.locator('label:has(input[value="CashOnDelivery"])').click();
    await expect(page.getByRole("radio", { name: t.payment.methods.CashOnDelivery })).toBeChecked();
    await page.locator('input[name="termsAccepted"]').check();
    const submitted = page.waitForResponse("**/api/v1/orders");
    await page.getByRole("button", { name: t.summary.confirm }).click();
    const response = await submitted;
    expect(response.ok()).toBe(true);
    expect(response.request().postDataJSON().expectedSubtotal).toBe(final.subtotal);
    const placed: Schemas["CustomerOrderView"] = await response.json();
    expect(placed.subtotal).toBe(view.subtotal);
    expect(placed.status).toBe("New");
    await expect(page.getByRole("heading", { level: 1, name: ar.orderSuccess.title })).toBeVisible();
    await page.getByRole("link", { name: ar.orderSuccess.track }).click();
    await expect(page).toHaveURL(/\/t\//);
  });
});
