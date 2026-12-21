import type { PosForm } from "./pos-rules.ts";

export function posSupplierSearchTerm(value: string): string | null {
  const text = value.trim()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
  if (text.length > 100) return null;
  if (/^[\d\s+()-]+$/.test(text)) {
    const digits = text.replace(/\D/g, "").replace(/^(?:00)?20(?=1\d{9}$)/, "0");
    return digits.length >= 4 ? digits : null;
  }
  return text.length >= 2 ? text : null;
}

/** A change of buyer clears contact and destination fields that may belong to someone else. */
export function withPosSupplier(form: PosForm, supplier: PosForm["supplier"]): PosForm {
  return {
    ...form,
    supplier,
    name: supplier?.name ?? "",
    phone: supplier?.phone ?? "",
    phoneHasWhatsApp: false,
    email: "",
    governorate: "",
    area: "",
    street: "",
    building: "",
    landmark: "",
    deliveryFee: ""
  };
}
