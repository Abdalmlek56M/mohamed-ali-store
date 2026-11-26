import { Platform, SOCIAL_PLATFORMS, distinctPhone, findLink } from "../../lib/contact.ts";
import type { ContactLink } from "../../lib/storefront.ts";

export interface ShopContactSource {
  contactLinks: ContactLink[];
  pickupAddress: string | null;
  whatsAppHours: string | null;
  mapUrl?: string | null;
}

/** What the top bar and the footer show about the shop, all taken from settings (never hard-coded). */
export interface ShopContacts {
  whatsApp: ContactLink | undefined;
  /** The phone link, unless it is the same number as WhatsApp. */
  phone: ContactLink | undefined;
  /** Social links shown on the site, WhatsApp excluded. */
  social: ContactLink[];
  address: string | null;
  hours: string | null;
  mapHref: string | null;
}

export function shopContacts(source: ShopContactSource): ShopContacts {
  const mapContact = findLink(source.contactLinks, "Map") ?? findLink(source.contactLinks, "Location");
  return {
    whatsApp: findLink(source.contactLinks, Platform.WhatsApp),
    phone: distinctPhone(source.contactLinks),
    social: source.contactLinks.filter(
      (link) => link.showOnSite && link.platform !== Platform.WhatsApp && (SOCIAL_PLATFORMS as readonly string[]).includes(link.platform)
    ),
    address: source.pickupAddress?.trim() || null,
    hours: source.whatsAppHours?.trim() || null,
    mapHref: source.mapUrl?.trim() || mapContact?.value?.trim() || null
  };
}
