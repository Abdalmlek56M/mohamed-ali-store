import assert from "node:assert/strict";
import { it } from "node:test";
import { saveBannerDraft } from "./banner-draft-rules.ts";

function fixture(wasLive = false, failOnMobile = false) {
  const calls: string[] = [];
  const applied: string[] = [];
  type Banner = { isActive: boolean; version: number };
  const actions = {
    wasLive,
    async save(isActive: boolean) {
      calls.push("save:" + isActive);
      return { isActive, version: 1 };
    },
    async artwork(banner: Banner, device: string, file: string | null) {
      calls.push([device, banner.version, file ?? "remove"].join(":"));
      if (failOnMobile && device === "mobile") throw new Error("mobile");
      return { ...banner, version: banner.version + 1 };
    },
    async publish(banner: Banner) {
      calls.push("publish:" + banner.version);
      return { isActive: true, version: banner.version + 1 };
    },
    applied(banner: Banner, device?: string) {
      applied.push((device ?? "fields") + ":" + banner.version);
    }
  };
  return { actions, calls, applied };
}

it("keeps a new banner inactive until both files are saved and publishes the latest version", async () => {
  const { actions, calls } = fixture();
  const result = await saveBannerDraft({ desktop: "d", mobile: "m" }, true, actions);
  assert.deepEqual(calls, ["save:false", "desktop:1:d", "mobile:2:m", "publish:3"]);
  assert.equal(result.isActive, true);
});

it("reports only successful operations for retry when a file fails, without publishing", async () => {
  const { actions, calls, applied } = fixture(false, true);
  await assert.rejects(saveBannerDraft({ desktop: "d", mobile: "m" }, true, actions), /mobile/);
  assert.deepEqual(applied, ["fields:1", "desktop:2"]);
  assert.deepEqual(calls, ["save:false", "desktop:1:d", "mobile:2:m"]);
});

it("keeps an existing live banner live and removes only explicitly discarded files", async () => {
  const { actions, calls } = fixture(true);
  await saveBannerDraft({ mobile: null }, true, actions);
  assert.deepEqual(calls, ["save:true", "mobile:1:remove"]);
});

it("does not publish inactive drafts or upload for field-only changes", async () => {
  const { actions, calls } = fixture();
  await saveBannerDraft({ desktop: "d" }, false, actions);
  await saveBannerDraft({}, true, actions);
  assert.deepEqual(calls, ["save:false", "desktop:1:d", "save:true"]);
});
