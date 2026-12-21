import type { BadgeTone } from "../../components/ds/Badge.tsx";

/** Which message a backend status/type string maps to; labels live in the `account` messages. Pure, so they are tested. */
function known<T extends string>(list: readonly T[], value: string): T | null {
  return list.find((item) => item === value) ?? null;
}

export const REQUEST_TYPES = ["Sell", "TradeIn", "Upgrade", "NotifyMe", "Support", "Contact", "Service", "Complaint", "Suggestion"] as const;
export type RequestTypeKey = (typeof REQUEST_TYPES)[number] | "Other";

export const REQUEST_STATUSES = ["New", "Following", "Offered", "Accepted", "Rejected", "Converted", "Closed"] as const;
export type RequestStatusKey = (typeof REQUEST_STATUSES)[number];

/** A request type the account page knows; anything new reads as "Other" rather than raw English. */
export function requestTypeKey(type: string): RequestTypeKey {
  return known(REQUEST_TYPES, type) ?? "Other";
}

/** A request status; an unknown one reads as the first ("received"). */
export function requestStatusKey(status: string): RequestStatusKey {
  return known(REQUEST_STATUSES, status) ?? "New";
}

export const WARRANTY_STATUSES = ["Active", "Expired", "Void"] as const;
export type WarrantyStatusKey = (typeof WARRANTY_STATUSES)[number];

export function warrantyStatusKey(status: string): WarrantyStatusKey | null {
  return known(WARRANTY_STATUSES, status);
}

export type InvoiceKindKey = "Build" | "Parts";

export function invoiceKindKey(kind: string): InvoiceKindKey | null {
  return known(["Build", "Parts"] as const, kind);
}

const PAYMENT_METHODS = ["Cash", "CashOnDelivery", "InstaPay", "Wallet", "BankTransfer", "Split"] as const;
export type PaymentMethodKey = typeof PAYMENT_METHODS[number];

export function paymentMethodKey(method: string): PaymentMethodKey | null {
  return known(PAYMENT_METHODS, method);
}

/** The invoice link token for a warranty: matched by invoice number, else by the order it belongs to. */
export function invoiceTokenFor(
  warranty: { invoiceNumber: string | null; orderReference: string },
  invoices: readonly { number: string; orderReference: string; accessToken: string }[]
): string | null {
  const byNumber = warranty.invoiceNumber ? invoices.find((invoice) => invoice.number === warranty.invoiceNumber) : undefined;
  return (byNumber ?? invoices.find((invoice) => invoice.orderReference === warranty.orderReference))?.accessToken ?? null;
}

export interface AccountNavItem {
  href: string;
  key: "orders" | "favourites" | "warranties" | "invoices" | "requests" | "builds" | "addresses" | "profile";
}

export const ACCOUNT_NAV: readonly AccountNavItem[] = [
  { href: "/account", key: "orders" },
  { href: "/account/favourites", key: "favourites" },
  { href: "/account/warranties", key: "warranties" },
  { href: "/account/invoices", key: "invoices" },
  { href: "/account/requests", key: "requests" },
  { href: "/account/builds", key: "builds" },
  { href: "/account/addresses", key: "addresses" },
  { href: "/account/profile", key: "profile" }
];

/** The account tabs without "My Builds" while the store does not allow build sharing. */
export function filterBuildSharingNav<T extends { key: string }>(items: readonly T[], buildSharingEnabled: boolean): T[] {
  return buildSharingEnabled ? [...items] : items.filter((item) => item.key !== "builds");
}

/** Whether `pathname` (without the locale) belongs to the nav item; the overview also covers the order pages. */
export function isActiveNav(href: string, pathname: string): boolean {
  if (href === "/account") return pathname === "/account" || pathname.startsWith("/account/orders");
  return pathname === href || pathname.startsWith(`${href}/`);
}

const REQUEST_TONES: Record<RequestStatusKey, BadgeTone> = {
  New: "brand",
  Following: "warning",
  Offered: "warning",
  Accepted: "success",
  Rejected: "danger",
  Converted: "success",
  Closed: "neutral"
};

/** The badge tone of a request status: waiting on the store or the customer is a warning, a good end is green. */
export function requestBadgeTone(status: string): BadgeTone {
  return REQUEST_TONES[requestStatusKey(status)];
}

const WARRANTY_TONES: Record<WarrantyStatusKey, BadgeTone> = { Active: "success", Expired: "neutral", Void: "danger" };

/** The badge tone of a warranty status; an unknown one reads as expired. */
export function warrantyBadgeTone(status: string): BadgeTone {
  const key = warrantyStatusKey(status);
  return key ? WARRANTY_TONES[key] : "neutral";
}

/** How full the warranty bar is coloured: plenty left is green, little is amber, almost none or none is red. */
export function batteryProgressTone(tone: "good" | "warn" | "low" | "empty"): "success" | "warning" | "danger" {
  return tone === "good" ? "success" : tone === "warn" ? "warning" : "danger";
}

/** The item a request names, or null when the API only had the internal item code (MA-0000), which customers never see. */
export function requestItemName(item: string | null): string | null {
  return item && !/^MA-\d+$/i.test(item.trim()) ? item : null;
}
