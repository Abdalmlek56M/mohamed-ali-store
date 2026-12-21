import { expect, test, type Page } from "@playwright/test";
import { ar, en } from "./support/copy";

test.use({ storageState: { cookies: [], origins: [] } });

const api = "**/api/v1";
const commissions = api + "/admin/retail/commissions";
const person = { id: "f169554c-e2d2-42b6-8254-9599f7ab415c", name: "Recovery broker", kind: "Broker", isActive: true };
const entryId = "7d39d834-242c-4f8c-8b74-89ae0012cdc8";
const accountId = "56c99347-a165-4369-8354-4c1922168f64";
const createdAtUtc = "2026-12-19T09:00:00Z";

async function mockStatement(page: Page, permissions: string[], received: () => number) {
  await page.route(api + "/identity/me", route => route.fulfill({
    json: { username: "qa", fullName: "Recovery staff", roles: ["Review"], permissions }
  }));
  await page.route(commissions + "/beneficiaries?*", route => route.fulfill({ json: [person] }));
  await page.route(commissions + "/beneficiaries/*/statement?*", route => route.fulfill({
    json: {
      beneficiary: person, accruedTotal: 150, paidTotal: 100, reversedTotal: 50, totalReversedAccrual: 150,
      outstandingTotal: 0, payableBalance: 0, recoveredTotal: received(), pendingAfterPayoutReviewTotal: 100 - received(),
      totalsComplete: true, entriesTotalCount: 1, entriesPageSize: 20, payoutsTotalCount: 0, payoutsPageSize: 20,
      entries: [{ id: entryId, entryType: "Reversal", status: "ReversedAfterPayoutReview", basis: "SaleFixedAmount",
        amount: -150, reversedPaidAmount: 100, reversedUnpaidAmount: 50, recoveredAmount: received(),
        recoverableAmount: 100 - received(), createdAtUtc, agreementId: "test-agreement" }],
      payouts: []
    }
  }));
}

for (const [copy, prefix, width] of [[ar, "/ar", 360], [en, "", 1440]] as const) {
  test(`a partial recovery requires confirmation and replays a lost result at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const t = copy.admin.commissions;
    const code = copy.account.stepUp;
    let collected = 0;
    await mockStatement(page, ["Purchasing.View", "Finance.VerifyPayment", "Finance.ViewVaults"], () => collected);
    await page.route(api + "/admin/retail/money/accounts", route => route.fulfill({
      json: [{ id: accountId, name: "Main vault", kind: "Cash", isActive: true },
        { id: "inactive", name: "Inactive vault", isActive: false }]
    }));
    await page.route(api + "/identity/antiforgery", route => route.fulfill({ json: { requestToken: "recovery-test-token" } }));
    await page.route(api + "/identity/step-up/request", route => route.fulfill({ status: 204 }));
    const attempts: { code: string | undefined; body: unknown }[] = [];
    await page.route(commissions + `/beneficiaries/${person.id}/entries/${entryId}/recoveries`, route => {
      const body = route.request().postDataJSON();
      attempts.push({ code: route.request().headers()["x-step-up-code"], body });
      if (!collected) {
        collected = body.amount;
        return route.abort();
      }
      return route.fulfill({ json: { ...body, entryId, occurredOn: "2026-12-19", createdAtUtc } });
    });
    await page.goto(prefix + "/admin/commissions");
    await page.getByRole("button", { name: new RegExp(person.name) }).click();
    await page.locator("summary").filter({ hasText: t.Reversal }).click();
    await page.getByRole("button", { name: t.recover, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: t.recover });
    const confirm = dialog.getByRole("button", { name: t.confirmRecovery });
    const account = dialog.getByRole("button", { name: t.recoveryAccount });
    await expect(confirm).toBeDisabled();
    await account.click();
    await expect(page.getByRole("option", { name: "Inactive vault" })).toHaveCount(0);
    await page.getByRole("option", { name: "Main vault" }).click();
    await dialog.getByLabel(t.amount, { exact: true }).fill("101");
    await dialog.getByRole("checkbox", { name: t.recoveryReceived }).check();
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel(t.amount, { exact: true }).fill(width === 360 ? "٢٥٫٥٠" : "25.50");
    await dialog.getByRole("checkbox", { name: t.recoveryReceived }).uncheck();
    await expect(confirm).toBeDisabled();
    await dialog.getByRole("checkbox", { name: t.recoveryReceived }).check();
    await dialog.getByLabel(t.recoveryNote).fill(" installment ");
    const enterCode = async () => {
      const stepUp = page.getByRole("dialog", { name: code.title });
      await stepUp.getByRole("button", { name: code.send, exact: true }).click();
      await stepUp.locator("input[name=stepUpCode]").fill("123456");
      await stepUp.getByRole("button", { name: code.confirm, exact: true }).click();
    };
    await confirm.click();
    expect(attempts).toHaveLength(0);
    await enterCode();
    await expect(dialog.getByText(t.recoveryUncertain)).toBeVisible();
    await dialog.getByRole("button", { name: t.close, exact: true }).last().click();
    await page.getByRole("button", { name: t.retryRecovery, exact: true }).click();
    await dialog.getByRole("button", { name: t.retryRecovery, exact: true }).click();
    await enterCode();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(t.recoveryDone)).toBeVisible();
    await expect(page.getByText(t.reviewTitle, { exact: true })).toBeVisible();
    expect(attempts).toHaveLength(2);
    expect(attempts[0]).toEqual({
      code: "123456",
      body: { operationId: expect.stringMatching(/^[a-f0-9-]{36}$/), moneyAccountId: accountId, amount: 25.5, note: "installment" }
    });
    expect(attempts[1]).toEqual(attempts[0]);
    const row = page.locator("details").filter({ hasText: t.Reversal });
    if (await row.getAttribute("open") === null) await row.locator("summary").click();
    await expect(row.getByText(t.recovered, { exact: true })).toBeVisible();
    const amounts = await row.locator("dd").allTextContents();
    expect(amounts.map(text => text.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) & 15)).replace("٫", ".")))
      .toEqual([expect.stringContaining("25.5"), expect.stringContaining("74.5")]);
  });
}

test("a viewer without verification cannot start a commission recovery", async ({ page }) => {
  await mockStatement(page, ["Finance.ViewReports", "Finance.ViewVaults", "Finance.Disburse"], () => 25);
  await page.goto("/admin/commissions");
  await page.getByRole("button", { name: new RegExp(person.name) }).click();
  await page.locator("summary").filter({ hasText: en.admin.commissions.Reversal }).click();
  await expect(page.getByText(en.admin.commissions.recoverable, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: en.admin.commissions.recover, exact: true })).toHaveCount(0);
});
