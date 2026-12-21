import type { Schemas } from "@mas/api-client";
import { isEgyptMobile, isEmail, normalizePhone } from "../requests/request-fields.ts";
import type { CartLine } from "../cart/cart-rules.ts";

export type FulfillmentMethod = "Delivery" | "Pickup";
export type PaymentMethod = "CashOnDelivery" | "InstaPay" | "Wallet";

export const CHECKOUT_USAGES = ["Gaming", "StudyWork", "Editing", "Streaming", "Upgrade", "Other"] as const;
export type CheckoutUsage = (typeof CHECKOUT_USAGES)[number];

export interface CheckoutFormState {
  name: string;
  phone: string;
  phoneHasWhatsApp: boolean;
  /** A second number for WhatsApp when the main phone is not on WhatsApp; sent only then. */
  whatsAppNumber: string;
  email: string;
  /** Typed again to catch a wrong address before the order is sent. */
  emailConfirm: string;
  fulfillment: FulfillmentMethod;
  governorate: string;
  area: string;
  street: string;
  building: string;
  floor: string;
  apartment: string;
  landmark: string;
  notes: string;
  usage: CheckoutUsage | null;
  usageNote: string;
  leadSource: string | null;
  paymentMethod: PaymentMethod | null;
  termsAccepted: boolean;
  /** The coupon the customer applied (already checked); empty for none. */
  couponCode: string;
}

export const EMPTY_FORM: CheckoutFormState = {
  name: "", phone: "", phoneHasWhatsApp: true, whatsAppNumber: "", email: "", emailConfirm: "", fulfillment: "Delivery", governorate: "", area: "",
  street: "", building: "", floor: "", apartment: "", landmark: "", notes: "", usage: null, usageNote: "", leadSource: null, paymentMethod: null,
  termsAccepted: false, couponCode: ""
};

/** Fields the form can flag; the message for each lives under `checkout.errors.<key>`. */
export type FieldKey = "name" | "phone" | "whatsAppNumber" | "email" | "emailConfirm" | "governorate" | "area" | "street" | "usageNote" | "paymentMethod" | "terms";

/** The order the form checks, top to bottom; the alert names them and focuses the first. */
export const FIELD_ORDER: readonly FieldKey[] = ["name", "phone", "whatsAppNumber", "email", "emailConfirm", "governorate", "area", "street", "usageNote", "paymentMethod", "terms"];

/** The input a field lives on, for focusing the first missing one. */
export const FIELD_INPUT: Record<FieldKey, string> = {
  name: "name",
  phone: "phone",
  whatsAppNumber: "whatsAppNumber",
  email: "email",
  emailConfirm: "emailConfirm",
  governorate: "governorate",
  area: "area",
  street: "street",
  usageNote: "usageNote",
  paymentMethod: "paymentMethod",
  terms: "termsAccepted"
};

/** "رقم الهاتف، المحافظة": the missing fields' names in form order. */
export function joinFieldNames(fields: readonly FieldKey[], names: Readonly<Record<FieldKey, string>>): string {
  return fields.map((field) => names[field]).join("، ");
}

/** The order lines the API expects: public codes only. A build sells one copy per line, so N copies become N lines. */
export function toOrderLines(lines: CartLine[]): Schemas["OrderLineRequest"][] {
  return lines.flatMap((line): Schemas["OrderLineRequest"][] => {
    const base = { code: line.code, stockItemId: null, assemblyId: null, salePrice: null, parts: null };
    if (line.kind === "Build") return Array.from({ length: line.quantity }, () => ({ ...base, quantity: 1, priceOption: null }));
    return [{ ...base, quantity: line.quantity, priceOption: line.priceOption }];
  });
}

const orNull = (value: string): string | null => value.trim() || null;

/** Combines building, optional floor, and optional apartment into one clean backend building string. */
export function formatBuildingLine(building: string, floor: string, apartment: string): string | null {
  const b = building.trim();
  const f = floor.trim();
  const a = apartment.trim();
  if (!b && !f && !a) return null;
  if (!f && !a) return b;
  const parts = [b, f ? `Floor ${f}` : "", a ? `Apt ${a}` : ""].filter(Boolean);
  return parts.join(" · ");
}

export function toCheckoutRequest(form: CheckoutFormState, lines: CartLine[]): Schemas["CheckoutRequest"] {
  const delivery = form.fulfillment === "Delivery";
  const whatsAppNumber = !form.phoneHasWhatsApp && form.whatsAppNumber.trim() ? normalizePhone(form.whatsAppNumber) : null;
  return {
    customer: {
      name: form.name.trim(),
      phone: normalizePhone(form.phone),
      phoneHasWhatsApp: form.phoneHasWhatsApp,
      email: orNull(form.email),
      whatsAppNumber
    },
    fulfillmentMethod: form.fulfillment,
    address: delivery
      ? {
          governorate: form.governorate, area: form.area.trim(), street: form.street.trim(),
          building: formatBuildingLine(form.building, form.floor, form.apartment), landmark: orNull(form.landmark)
        }
      : null,
    paymentMethod: form.paymentMethod,
    items: toOrderLines(lines),
    notes: orNull(form.notes),
    usage: form.usage,
    usageNote: form.usage === "Other" ? orNull(form.usageNote) : null,
    leadSource: form.leadSource,
    termsAccepted: form.termsAccepted,
    couponCode: orNull(form.couponCode)
  };
}

/** Validates only the fields belonging to one checkout wizard step (1 = Customer, 2 = Fulfillment/Address, 3 = Payment/Terms). */
export function validateCheckoutStep(form: CheckoutFormState, step: 1 | 2 | 3): FieldKey[] {
  const all = validateCheckout(form);
  if (step === 1) return all.filter((f) => f === "name" || f === "phone" || f === "whatsAppNumber" || f === "email" || f === "emailConfirm");
  if (step === 2) return all.filter((f) => f === "governorate" || f === "area" || f === "street");
  return all.filter((f) => f === "usageNote" || f === "paymentMethod" || f === "terms");
}

/** Client-side checks before sending; the server validates again. */
export function validateCheckout(form: CheckoutFormState): FieldKey[] {
  const found: FieldKey[] = [];
  if (!form.name.trim()) found.push("name");
  if (!isEgyptMobile(form.phone)) found.push("phone");
  if (!form.phoneHasWhatsApp && form.whatsAppNumber.trim() && !isEgyptMobile(form.whatsAppNumber)) found.push("whatsAppNumber");
  const email = form.email.trim();
  if (email && !isEmail(email)) found.push("email");
  else if (email && email.toLowerCase() !== form.emailConfirm.trim().toLowerCase()) found.push("emailConfirm");
  if (form.fulfillment === "Delivery") {
    if (!form.governorate) found.push("governorate");
    if (!form.area.trim()) found.push("area");
    if (!form.street.trim()) found.push("street");
  }
  if (form.usage === "Other" && !form.usageNote.trim()) found.push("usageNote");
  if (!form.paymentMethod) found.push("paymentMethod");
  if (!form.termsAccepted) found.push("terms");
  return found;
}
