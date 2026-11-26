import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shopContacts } from "./shop-contacts.ts";

const link = (platform: string, value: string, showOnSite = true) => ({ platform, value, showOnSite, showInFloatingButton: false });

describe("shopContacts", () => {
  it("takes social links that are shown on the site, without WhatsApp", () => {
    const result = shopContacts({
      contactLinks: [link("WhatsApp", "201021784472"), link("Facebook", "https://fb.com/x"), link("Instagram", "https://ig.com/x", false)],
      pickupAddress: "Smouha",
      whatsAppHours: null
    });
    assert.deepEqual(result.social.map((l) => l.platform), ["Facebook"]);
    assert.equal(result.whatsApp?.value, "201021784472");
  });

  it("hides a phone that repeats the WhatsApp number", () => {
    const same = shopContacts({ contactLinks: [link("WhatsApp", "201021784472"), link("Phone", "201021784472")], pickupAddress: null, whatsAppHours: null });
    assert.equal(same.phone, undefined);
    const other = shopContacts({ contactLinks: [link("WhatsApp", "201021784472"), link("Phone", "201000000000")], pickupAddress: null, whatsAppHours: null });
    assert.equal(other.phone?.value, "201000000000");
  });

  it("prefers the explicit map url and trims empty text to null", () => {
    const result = shopContacts({
      contactLinks: [link("Map", "https://maps/a")],
      pickupAddress: "  ",
      whatsAppHours: "",
      mapUrl: "https://maps/b"
    });
    assert.equal(result.mapHref, "https://maps/b");
    assert.equal(result.address, null);
    assert.equal(result.hours, null);
  });
});
