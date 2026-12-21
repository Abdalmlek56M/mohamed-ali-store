import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bannerVisual,
  bannerFormValid,
  bannerScheduleState,
  cairoDateTimeLocalToIso,
  clampFocal,
  emptyBannerForm,
  evaluateBannerImageFit,
  isoToCairoDateTimeLocal,
  resolveBannerHref
} from "./banner-rules.ts";

it("prefers uploaded artwork and only illustrates an explicit builder link", () => {
  assert.deepEqual(bannerVisual("/builder", "/banner.webp"), { imageSrc: "/banner.webp", isArtwork: true });
  assert.deepEqual(bannerVisual("/builder"), { imageSrc: "/images/categories/motherboard-v2.png" });
  assert.deepEqual(bannerVisual(null), {});
  assert.deepEqual(bannerVisual(null, undefined, "/mobile.webp"), { mobileImageSrc: "/mobile.webp", isArtwork: true });
  assert.deepEqual(bannerVisual(null, "/wide.webp", "/mobile.webp"), {
    imageSrc: "/wide.webp", mobileImageSrc: "/mobile.webp", isArtwork: true
  });
  assert.deepEqual(bannerVisual("/offers"), {});
});

describe("resolveBannerHref", () => {
  it("resolves product, category, build, url, and none cleanly", () => {
    assert.equal(resolveBannerHref("none", "anything"), null);
    assert.equal(resolveBannerHref("product", "rtx-4070-super"), "/p/rtx-4070-super");
    assert.equal(resolveBannerHref("category", "gpus"), "/products?category=gpus");
    assert.equal(resolveBannerHref("build", "BLD-12"), "/builds/BLD-12");
    assert.equal(resolveBannerHref("url", "/builder"), "/builder");
    assert.equal(resolveBannerHref("url", "/bulider?from=demo"), "/builder?from=demo");
    assert.equal(resolveBannerHref("url", "https://example.org/bulider"), "https://example.org/bulider");
  });
});

describe("bannerScheduleState", () => {
  it("expires at the exact end instant", () => {
    const end = "2026-12-13T11:00:00Z";
    assert.equal(bannerScheduleState({ isActive: true, startsAtUtc: null, endsAtUtc: end }, new Date(end)), "expired");
  });
  const now = new Date("2026-12-13T12:00:00Z");
  it("classifies inactive, scheduled, live, and expired banners", () => {
    assert.equal(bannerScheduleState({ isActive: false, startsAtUtc: null, endsAtUtc: null }, now), "inactive");
    assert.equal(bannerScheduleState({ isActive: true, startsAtUtc: "2026-12-14T00:00:00Z", endsAtUtc: null }, now), "scheduled");
    assert.equal(bannerScheduleState({ isActive: true, startsAtUtc: "2026-12-12T00:00:00Z", endsAtUtc: "2026-12-15T00:00:00Z" }, now), "live");
    assert.equal(bannerScheduleState({ isActive: true, startsAtUtc: null, endsAtUtc: "2026-12-13T11:00:00Z" }, now), "expired");
  });
});

describe("Cairo datetime round-trip", () => {
  it("rejects a missing or repeated local hour instead of removing a schedule boundary", () => {
    const draft = { ...emptyBannerForm(), titleAr: "عرض", titleEn: "Deal" };
    for (const local of ["2026-04-24T00:30", "2026-10-29T23:30", "2026-02-30T11:00"]) {
      assert.equal(cairoDateTimeLocalToIso(local), null);
      assert.equal(bannerFormValid({ ...draft, startsAt: local }), false);
    }
    assert.equal(cairoDateTimeLocalToIso("2026-04-24T01:30"), "2026-04-23T22:30:00.000Z");
  });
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

describe("banner size & focal rules", () => {
  it("evaluates recommended dimensions and aspect ratio drift cleanly", () => {
    assert.equal(evaluateBannerImageFit(1920, 640, "hero", "desktop").status, "good");
    assert.equal(evaluateBannerImageFit(600, 200, "hero", "desktop").status, "small");
    assert.equal(evaluateBannerImageFit(1080, 1080, "strip", "desktop").status, "ratioMismatch");
    assert.equal(evaluateBannerImageFit(1080, 1080, "hero", "mobile").status, "good");
    assert.equal(clampFocal(-10), 0);
    assert.equal(clampFocal(150), 100);
    assert.equal(clampFocal(33.6), 34);
  });
});
