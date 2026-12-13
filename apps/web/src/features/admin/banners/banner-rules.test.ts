import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bannerFormValid,
  bannerScheduleState,
  cairoDateTimeLocalToIso,
  emptyBannerForm,
  isoToCairoDateTimeLocal,
  resolveBannerHref
} from "./banner-rules.ts";

describe("resolveBannerHref", () => {
  it("resolves product, category, build, url, and none cleanly", () => {
    assert.equal(resolveBannerHref("none", "anything"), null);
    assert.equal(resolveBannerHref("product", "rtx-4070-super"), "/p/rtx-4070-super");
    assert.equal(resolveBannerHref("category", "gpus"), "/products?category=gpus");
    assert.equal(resolveBannerHref("build", "BLD-12"), "/builds/BLD-12");
    assert.equal(resolveBannerHref("url", "/builder"), "/builder");
  });
});

describe("bannerScheduleState", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  it("classifies inactive, scheduled, live, and expired banners", () => {
    assert.equal(bannerScheduleState({ isActive: false, startsAtUtc: null, endsAtUtc: null }, now), "inactive");
    assert.equal(bannerScheduleState({ isActive: true, startsAtUtc: "2026-12-14T00:00:00Z", endsAtUtc: null }, now), "scheduled");
    assert.equal(bannerScheduleState({ isActive: true, startsAtUtc: "2026-12-12T00:00:00Z", endsAtUtc: "2026-12-15T00:00:00Z" }, now), "live");
    assert.equal(bannerScheduleState({ isActive: true, startsAtUtc: null, endsAtUtc: "2026-12-13T11:00:00Z" }, now), "expired");
  });
});

describe("Cairo datetime round-trip", () => {
  it("converts Cairo local datetime to UTC ISO and back cleanly", () => {
    const iso = cairoDateTimeLocalToIso("2026-12-13T18:30");
    assert.equal(iso, "2026-12-13T16:30:00.000Z");
    assert.equal(isoToCairoDateTimeLocal(iso), "2026-12-13T18:30");
  });
});

describe("bannerFormValid", () => {
  it("validates required titles, link targets, and date ordering", () => {
    const base = { ...emptyBannerForm(), titleAr: "عرض", titleEn: "Deal" };
    assert.equal(bannerFormValid(base), true);
    assert.equal(bannerFormValid({ ...base, linkType: "category", linkTarget: "" }), false);
    assert.equal(bannerFormValid({ ...base, linkType: "category", linkTarget: "gpus" }), true);
    assert.equal(bannerFormValid({ ...base, startsAt: "2026-12-15T10:00", endsAt: "2026-12-14T10:00" }), false);
  });
});
