import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  activeFeatures, heroQuickLinks, BUDGET_BANDS, BUILD_PARTS_SHOWN, brandHref, budgetHref, offerHref, runningOffers, toOfferProducts, toOfferSlides, toReadyBuildCards,
  type BuildSource, type OfferLineSource, type OfferSource
} from "./home-rules.ts";

const line = (patch: Partial<OfferLineSource> = {}): OfferLineSource => ({
  productId: "p1", productName: "MSI RTX 4060", basePrice: 20000, offerPrice: 18000, thumbnailStorageKey: "k/a-thumb.webp", categorySlug: "graphics-cards", sortOrder: 0, ...patch
});
const offer = (patch: Partial<OfferSource> = {}): OfferSource => ({
  id: "o1", titleAr: "عرض", titleEn: "Offer", descriptionAr: "وصف", descriptionEn: null, endsAtUtc: null, items: [line()], ...patch
});
const NOW = new Date("2026-11-26T12:00:00Z");

it("avoids repeating the main campaign in the quick links", () => {
  const keys = (hrefs: string[]) => heroQuickLinks(hrefs.map((href) => ({ href }))).map((link) => link.key);
  assert.deepEqual(keys([]), ["builds", "used"]);
  assert.deepEqual(keys(["/offers"]), ["builder", "builds"]);
  assert.deepEqual(keys(["/builder#cpu"]), ["builds", "used"]);
  assert.deepEqual(keys(["/builder", "/builds", "/products?condition=Used"]), []);
});

describe("running offers", () => {
  it("drops expired offers and offers without items", () => {
    const kept = runningOffers([offer(), offer({ id: "old", endsAtUtc: "2026-11-01T00:00:00Z" }), offer({ id: "empty", items: [] }), offer({ id: "soon", endsAtUtc: "2026-12-01T00:00:00Z" })], NOW);
    assert.deepEqual(kept.map((o) => o.id), ["o1", "soon"]);
  });
});

describe("offer links", () => {
  it("one product searches the catalog for it", () => {
    assert.equal(offerHref(offer()), "/products?search=MSI+RTX+4060");
  });
  it("several products of one category open that category, mixed categories open the catalog", () => {
    const same = offer({ items: [line(), line({ productId: "p2", productName: "Other" })] });
    assert.equal(offerHref(same), "/products?category=graphics-cards");
    const mixed = offer({ items: [line(), line({ productId: "p2", categorySlug: "cpu" })] });
    assert.equal(offerHref(mixed), "/products");
    const noCategory = offer({ items: [line({ categorySlug: null }), line({ productId: "p2", categorySlug: null })] });
    assert.equal(offerHref(noCategory), "/products");
  });
});

describe("offer slides", () => {
  it("uses the visitor's language with a fallback, the first photo and the link", () => {
    const [en] = toOfferSlides([offer()], "en");
    assert.deepEqual([en?.title, en?.text, en?.imageSrc], ["Offer", "وصف", "/api/v1/catalog/media/k/a-thumb.webp"]);
    const [ar] = toOfferSlides([offer()], "ar");
    assert.equal(ar?.title, "عرض");
  });
  it("takes the photo of the first item that has one, in item order, and none when no item has one", () => {
    const [slide] = toOfferSlides([offer({ items: [line({ thumbnailStorageKey: null, sortOrder: 0 }), line({ productId: "p2", thumbnailStorageKey: "k/b.webp", sortOrder: 1 })] })], "en");
    assert.equal(slide?.imageSrc, "/api/v1/catalog/media/k/b.webp");
    const [bare] = toOfferSlides([offer({ items: [line({ thumbnailStorageKey: null })] })], "en");
    assert.equal(bare?.imageSrc, undefined);
  });
});

describe("offer products", () => {
  it("lists each product once at its lowest offer price with the old price", () => {
    const products = toOfferProducts([offer(), offer({ id: "o2", items: [line({ offerPrice: 17000 }), line({ productId: "p2", productName: "B", basePrice: 100, offerPrice: 100 })] })]);
    assert.deepEqual(products.map((p) => [p.id, p.price, p.previousPrice]), [["p1", 17000, 20000], ["p2", 100, undefined]]);
  });
});

describe("feature strip", () => {
  const facts = { hasShippingRates: true, pickupEnabled: true, cashOnDelivery: true, paymentMethodCount: 3 };
  it("shows only the facts that are true", () => {
    assert.deepEqual(activeFeatures(facts), ["delivery", "pickup", "cash", "payment"]);
    assert.deepEqual(activeFeatures({ ...facts, hasShippingRates: false, cashOnDelivery: false, paymentMethodCount: 1 }), ["pickup"]);
    assert.deepEqual(activeFeatures({ ...facts, pickupEnabled: false, paymentMethodCount: 0 }), ["delivery", "cash"]);
  });
});

describe("budget and brand links", () => {
  it("builds the catalog price filters", () => {
    assert.deepEqual(BUDGET_BANDS.map(budgetHref), ["/products?max=5000", "/products?min=5000&max=15000", "/products?min=15000&max=30000", "/products?min=30000"]);
    assert.equal(brandHref("msi"), "/products?brand=msi");
  });
});

describe("ready build cards", () => {
  const build = (patch: Partial<BuildSource> = {}): BuildSource => ({
    id: "b1", code: "BLD-01", titleAr: "تجميعة", titleEn: "Gaming Build", salePrice: 46900, sellMode: "Full", copies: 1, warrantyLabel: null, suitableForAr: null, suitableForEn: null,
    photos: [{ storageKey: "b/a.webp", thumbnailStorageKey: "b/a-thumb.webp" }], units: Array.from({ length: 7 }, (_, i) => ({ name: `Part ${i}` })), ...patch
  });
  it("shows the main parts, the total count, the price and the link; sold-out builds are left out", () => {
    const [card, ...rest] = toReadyBuildCards([build(), build({ id: "b2", copies: 0 })], "en", 8);
    assert.equal(rest.length, 0);
    assert.deepEqual([card?.title, card?.href, card?.price, card?.partCount, card?.parts.length, card?.imageSrc], ["Gaming Build", "/builds/BLD-01", 46900, 7, BUILD_PARTS_SHOWN, "/api/v1/catalog/media/b/a-thumb.webp"]);
  });
  it("respects the limit and copes with no photo", () => {
    const cards = toReadyBuildCards([build({ photos: [] }), build({ id: "b2" }), build({ id: "b3" })], "en", 2);
    assert.equal(cards.length, 2);
    assert.equal(cards[0]?.imageSrc, undefined);
  });
});
