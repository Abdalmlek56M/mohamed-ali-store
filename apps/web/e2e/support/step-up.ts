import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { ar } from "./copy";
import { latestCode, postJson, type PreviewCode } from "./api";
import { OWNER_EMAIL } from "./env";

async function afterCooldown(request: APIRequestContext) {
  const previous = await latestCode(request, OWNER_EMAIL);
  // The isolated preview enforces a 60s cooldown, and codes have a 5 minute lifetime.
  if (previous?.purpose === "StepUp") {
    const remaining = Date.parse(previous.expiresAtUtc) - 240_000 + 1_000 - Date.now();
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, Math.min(remaining, 61_000)));
  }
  return previous;
}

async function freshCode(request: APIRequestContext, previous: PreviewCode | null) {
  // The preview outbox polls every five seconds. Allow two polls plus scheduling overhead.
  let fresh = "";
  await expect.poll(async () => {
    const current = await latestCode(request, OWNER_EMAIL);
    fresh = current?.purpose === "StepUp" && current.expiresAtUtc !== previous?.expiresAtUtc ? current.code : "";
    return !!fresh;
  }, { timeout: 12_000 }).toBe(true);
  return fresh;
}

export async function requestStepUpHeaders(request: APIRequestContext) {
  const previous = await afterCooldown(request);
  await postJson(request, "/api/v1/identity/step-up/request");
  return { "X-Step-Up-Code": await freshCode(request, previous) };
}

export async function approve(page: Page) {
  const dialog = page.getByRole("dialog", { name: ar.account.stepUp.title });
  await expect(dialog).toBeVisible();
  const previous = await afterCooldown(page.request);
  await dialog.getByRole("button", { name: ar.account.stepUp.send, exact: true }).click();
  const input = dialog.locator('input[name="stepUpCode"]');
  await expect(input).toBeVisible();
  await input.fill(await freshCode(page.request, previous));
  await dialog.getByRole("button", { name: ar.account.stepUp.confirm, exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
