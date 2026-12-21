import { expect, test } from "@playwright/test";
import { SIGNED_OUT } from "./support/env";

test.use({ storageState: SIGNED_OUT });

test("one stream per visible tab recovers from silence, ignores heartbeats and stops while hidden", async ({ page }) => {
  await page.clock.install();
  // Emulate an intermediary that silently stops forwarding events without notifying the browser.
  await page.addInitScript(() => {
    const state = { opened: 0, active: 0, peak: 0 };
    class SilentStream {
      static CLOSED = 2;
      readyState = 1;
      onmessage?: (event: MessageEvent<string>) => void;
      constructor() {
        state.opened++;
        state.peak = Math.max(state.peak, ++state.active);
        window.addEventListener("qa-revision", this.frame);
      }
      frame = () => this.onmessage?.(new MessageEvent("message", { data: "stock.content.settings." }));
      close() {
        if (this.readyState === SilentStream.CLOSED) return;
        window.removeEventListener("qa-revision", this.frame);
        this.readyState = SilentStream.CLOSED;
        state.active--;
      }
    }
    Object.assign(window, { EventSource: SilentStream, qaStreams: state });
  });
  const counts = () => page.evaluate(() => (window as Window & { qaStreams?: { opened: number; active: number; peak: number } }).qaStreams);
  const revision = () => page.evaluate(() => window.dispatchEvent(new Event("qa-revision")));
  const visibility = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

  await page.goto("/ar/products");
  await expect.poll(counts).toEqual({ opened: 1, active: 1, peak: 1 });
  let renders = 0;
  page.on("request", request => {
    // Next prefetches catalog filter links when time advances. Count refreshes of the current URL only.
    const url = new URL(request.url());
    const headers = request.headers();
    url.searchParams.delete("_rsc");
    if (url.pathname === "/ar/products" && !url.search && headers.rsc === "1" &&
        !headers["next-router-prefetch"] && !headers["next-router-segment-prefetch"]) renders++;
  });
  for (let n = 0; n < 3; n++) {
    await revision();
    await page.clock.fastForward(20_000);
  }
  expect(await counts()).toEqual({ opened: 1, active: 1, peak: 1 });
  expect(renders).toBe(0);

  await page.clock.fastForward(26_000);
  await page.clock.fastForward(3_000);
  await expect.poll(counts).toEqual({ opened: 2, active: 1, peak: 1 });
  await expect.poll(() => renders).toBe(1);
  await visibility(true);
  await page.clock.fastForward(100_000);
  expect(await counts()).toEqual({ opened: 2, active: 0, peak: 1 });
  await visibility(false);
  await revision();
  await page.clock.fastForward(1_000);
  expect(await counts()).toEqual({ opened: 3, active: 1, peak: 1 });
  expect(renders).toBe(1);
});
