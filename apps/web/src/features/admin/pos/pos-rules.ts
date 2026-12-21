/**
 * ADM-POS: the cart, the customer/fulfillment/payment form and the sale request the API expects. An empty item or whole-build price requests automatic pricing (P05-DEC-01).
 * The server prices, checks the discount limit and stock, and decides. Pure, so it is tested.
 */
import type { Schemas } from "@mas/api-client";
import type { StorePaymentMethod } from "../orders/order-rules.ts";

export const PRICE_OPTIONS = ["Alone", "WithBoard", "InBuild"] as const;
export type PriceOption = (typeof PRICE_OPTIONS)[number];

export const POS_USAGES = ["Gaming", "StudyWork", "Editing", "Streaming", "Upgrade", "Other"] as const;
export type PosUsage = (typeof POS_USAGES)[number];

/** A stock item found by the search: `stockItemId` when it came from the inventory, else it is sent by its code. */
export interface ItemPick {
  stockItemId: string | null;
  code: string;
  name: string;
  condition: string;
  warrantyLabel: string | null;
  prices: { alone: number; withBoard: number; inBuild: number };
  available: number;
  /** The sale prices the item's category offers, in the order shown (the others are hidden and cannot be picked). */
  priceOptions: readonly PriceOption[];
  priceLabels?: Schemas["PriceTierLabels"] | null;
}

export interface BuildPart {
  unitId: string;
  name: string;
  code: string;
  condition: string;
  warrantyLabel: string | null;
  partPrice: number;
}

/** A build to sell; `parts` is null when they are not known (sold whole only). */
export interface BuildPick {
  assemblyId: string;
  code: string;
  name: string;
  salePrice: number;
  splittable: boolean;
  parts: BuildPart[] | null;
}

/** The known price options named in `names`, in the usual order; none named (an old answer) means all three. */
export function offeredOptions(names: readonly string[] | null | undefined): readonly PriceOption[] {
  const offered = PRICE_OPTIONS.filter((option) => names?.includes(option));
  return offered.length > 0 ? offered : PRICE_OPTIONS;
}

/** Store rows carry their offered prices; inventory rows get them from their category (`optionsOf`). */
export function toItemPick(
  row: Schemas["StockItemAdminView"] | Schemas["StoreItemCard"],
  optionsOf: (categoryId: string | null) => readonly PriceOption[] = () => PRICE_OPTIONS
): ItemPick {
  const admin = "id" in row;
  const modes = admin ? row.effectivePriceOptions ?? row.priceOptions : null;
  return {
    stockItemId: admin ? row.id : null,
    code: row.code,
    name: row.modelName,
    condition: row.condition,
    warrantyLabel: row.warrantyLabel,
    prices: row.prices,
    available: admin ? row.availableCount : row.available,
    priceLabels: admin ? row.effectivePriceLabels : row.priceLabels,
    priceOptions: modes ? offeredOptions([modes.alone ? "Alone" : "", modes.withBoard ? "WithBoard" : "", modes.inBuild ? "InBuild" : ""])
      : admin ? optionsOf(row.categoryId) : offeredOptions(row.priceOptions)
  };
}

export function toBuildPick(row: Schemas["AssemblyView"] | Schemas["AssemblyPublicView"]): BuildPick {
  const admin = "name" in row;
  const name = admin ? row.publicTitleAr ?? row.publicTitleEn ?? row.name : row.titleAr ?? row.titleEn ?? row.code;
  const parts = admin
    ? row.units.map((unit): BuildPart => ({
        unitId: unit.unitId, name: unit.name, code: unit.stockItemCode, condition: unit.condition,
        warrantyLabel: unit.warrantyLabel, partPrice: unit.partPrice
      }))
    : null;
  return {
    assemblyId: row.id, code: row.code, name, salePrice: row.salePrice,
    splittable: row.sellMode === "FullOrSplit" && parts !== null, parts
  };
}

export interface ItemLine {
  kind: "item";
  key: string;
  pick: ItemPick;
  priceOption: PriceOption;
  quantity: number;
  /** Per piece. Empty selects server pricing, even when the preview shows a number. */
  salePrice: string;
}

export interface BuildLine {
  kind: "build";
  key: string;
  pick: BuildPick;
  /** Whole build: one sale price. Split: the chosen parts, each with its own sale price. */
  mode: "whole" | "split";
  salePrice: string;
  parts: Record<string, { selected: boolean; salePrice: string }>;
}

export type CartLine = ItemLine | BuildLine;

/** A whole assembly counts once. Split sales count only the selected components. */
export function saleUnitCount(cart: readonly CartLine[]): number {
  return cart.reduce((n, line) => n + (line.kind === "item" ? line.quantity : line.mode === "whole" ? 1 : selectedParts(line).length), 0);
}

export function groupedPrices(pick: ItemPick): [number, PriceOption[]][] {
  const tiers = new Map<number, PriceOption[]>();
  for (const option of pick.priceOptions) {
    const price = shownPrice(pick, option);
    tiers.set(price, [...(tiers.get(price) ?? []), option]);
  }
  return [...tiers];
}

export function shownPrice(pick: ItemPick, option: PriceOption): number {
  return option === "WithBoard" ? pick.prices.withBoard : option === "InBuild" ? pick.prices.inBuild : pick.prices.alone;
}

const money = (value: number) => String(value);

export function itemLine(pick: ItemPick): ItemLine {
  const priceOption = pick.priceOptions[0] ?? "Alone";
  return { kind: "item", key: `item:${pick.code}`, pick, priceOption, quantity: 1, salePrice: "" };
}

export function buildLine(pick: BuildPick): BuildLine {
  const parts = Object.fromEntries((pick.parts ?? []).map((part) => [part.unitId, { selected: false, salePrice: money(part.partPrice) }]));
  return { kind: "build", key: `build:${pick.code}`, pick, mode: "whole", salePrice: "", parts };
}

/**
 * What Enter adds from the item search: the item whose code is exactly what was typed (a scanned or typed code), or the only item found;
 * `null` when there are several candidates (the cashier picks one) or none.
 */
export function soleMatch(items: readonly ItemPick[], query: string): ItemPick | null {
  const code = query.trim().toLowerCase();
  const exact = items.filter((pick) => pick.code.toLowerCase() === code);
  if (exact.length === 1) return exact[0] ?? null;
  return items.length === 1 ? items[0] ?? null : null;
}

/** Adds a pick, or one more piece of an item already in the cart (up to what is available); a build is added once. */
export function addToCart(cart: readonly CartLine[], line: CartLine): CartLine[] {
  const existing = cart.find((entry) => entry.key === line.key);
  if (!existing) return [...cart, line];
  if (existing.kind !== "item") return [...cart];
  return cart.map((entry) => entry === existing && entry.kind === "item"
    ? { ...entry, quantity: Math.min(entry.quantity + 1, entry.pick.available) }
    : entry);
}

/** Validate decimal places as typed. Multiplying 19.90 by 100 in binary floats loses a fraction. */
function piastres(text: string): number | null {
  const value = text.trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && Math.round((cents / 100) * 100) === cents ? cents : null;
}

export function moneyValid(text: string): boolean {
  return piastres(text) !== null;
}

const toMoney = (text: string): number | null => (moneyValid(text) ? Number(text) : null);

export function selectedParts(line: BuildLine): BuildPart[] {
  return (line.pick.parts ?? []).filter((part) => line.parts[part.unitId]?.selected);
}

/** One API line per cart line; a split build sends its chosen parts. */
export function toOrderLine(line: CartLine): Schemas["OrderLineRequest"] {
  if (line.kind === "item") {
    return {
      stockItemId: line.pick.stockItemId, assemblyId: null, code: line.pick.stockItemId ? null : line.pick.code,
      quantity: line.quantity, priceOption: line.priceOption, salePrice: toMoney(line.salePrice), parts: null
    };
  }
  const split = line.mode === "split";
  return {
    stockItemId: null, assemblyId: line.pick.assemblyId, code: null, quantity: 1, priceOption: null,
    salePrice: split ? null : toMoney(line.salePrice),
    parts: split ? selectedParts(line).map((part) => ({ unitId: part.unitId, salePrice: toMoney(line.parts[part.unitId]!.salePrice) })) : null
  };
}

/** Lines the API can price: a split build needs at least one part. */
export function sendableLines(cart: readonly CartLine[]): CartLine[] {
  return cart.filter((line) => line.kind === "item" || line.mode === "whole" || selectedParts(line).length > 0);
}

export interface PaymentRow {
  key: string;
  method: StorePaymentMethod;
  amount: string;
}

export interface PosForm {
  supplier?: Schemas["PosSupplierView"];
  name: string;
  phone: string;
  phoneHasWhatsApp: boolean;
  email: string;
  fulfillment: "Pickup" | "Delivery";
  governorate: string;
  area: string;
  street: string;
  building: string;
  landmark: string;
  /** Empty: the fee from the shipping settings for the governorate. */
  deliveryFee: string;
  discount: string;
  /** A coupon code to apply after the staff discount; empty for none. */
  couponCode: string;
  leadSource: string | null;
  usage: PosUsage | null;
  usageNote: string;
  notes: string;
  payments: PaymentRow[];
}

export const EMPTY_POS_FORM: PosForm = {
  name: "", phone: "", phoneHasWhatsApp: true, email: "", fulfillment: "Pickup", governorate: "", area: "", street: "",
  building: "", landmark: "", deliveryFee: "", discount: "", couponCode: "", leadSource: null, usage: null, usageNote: "", notes: "",
  payments: [{ key: "p0", method: "Cash", amount: "" }]
};

const orNull = (value: string): string | null => value.trim() || null;

/** Digits only, +20 / 0020 read as a local Egyptian mobile; the server accepts 8–15 digits. */
export function posPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.replace(/^(?:00)?20(?=1\d{9}$)/, "0");
}

export const posPhoneValid = (value: string) => posPhone(value).length >= 8 && posPhone(value).length <= 15;

/** Payment rows with an amount; empty rows are ignored. */
export function filledPayments(payments: readonly PaymentRow[]): PaymentRow[] {
  return payments.filter((row) => row.amount.trim() !== "");
}

export function paidTotal(payments: readonly PaymentRow[]): number {
  return filledPayments(payments).reduce((sum, row) => sum + (piastres(row.amount) ?? 0), 0) / 100;
}

export function toSaleRequest(cart: readonly CartLine[], form: PosForm, confirm: boolean): Schemas["PosSaleRequest"] {
  const delivery = form.fulfillment === "Delivery";
  return {
    customer: { name: form.name.trim(), phone: posPhone(form.phone), phoneHasWhatsApp: form.phoneHasWhatsApp, email: orNull(form.email) },
    ...(form.supplier ? { supplierId: form.supplier.id, supplierRowVersion: form.supplier.rowVersion } : {}),
    fulfillmentMethod: form.fulfillment,
    address: delivery
      ? { governorate: form.governorate, area: form.area.trim(), street: form.street.trim(), building: orNull(form.building), landmark: orNull(form.landmark) }
      : null,
    items: sendableLines(cart).map(toOrderLine),
    discount: toMoney(form.discount) ?? 0,
    couponCode: orNull(form.couponCode.toUpperCase()),
    deliveryFee: delivery ? toMoney(form.deliveryFee) : null,
    payments: filledPayments(form.payments).map((row) => ({ method: row.method, amount: toMoney(row.amount) ?? 0, moneyAccountId: null })),
    leadSource: form.leadSource,
    usage: form.usage,
    usageNote: form.usage === "Other" ? orNull(form.usageNote) : null,
    notes: orNull(form.notes),
    confirm
  };
}

export type PosField =
  | "lines" | "salePrice" | "parts" | "name" | "phone" | "email" | "governorate" | "area" | "street" | "deliveryFee" | "discount"
  | "usageNote" | "payments" | "overpaid";

/** Client-side checks before selling (the server checks again, including stock, the discount limit and the blacklist). */
export function validateSale(cart: readonly CartLine[], form: PosForm, total: number | null): PosField[] {
  const found: PosField[] = [];
  if (cart.length === 0) found.push("lines");
  const prices = cart.flatMap((line) => line.kind === "item" || line.mode === "whole"
    ? (line.salePrice === "" ? [] : [line.salePrice])
    : selectedParts(line).map((part) => line.parts[part.unitId]!.salePrice));
  if (prices.some((price) => !moneyValid(price))) found.push("salePrice");
  if (cart.some((line) => line.kind === "build" && line.mode === "split" && selectedParts(line).length === 0)) found.push("parts");
  if (!form.name.trim()) found.push("name");
  if (!posPhoneValid(form.phone)) found.push("phone");
  if (form.email.trim() && !/^[^\s@]+@[^\s@]+$/.test(form.email.trim())) found.push("email");
  if (form.fulfillment === "Delivery") {
    if (!form.governorate) found.push("governorate");
    if (!form.area.trim()) found.push("area");
    if (!form.street.trim()) found.push("street");
    if (form.deliveryFee.trim() && !moneyValid(form.deliveryFee)) found.push("deliveryFee");
  }
  if (form.discount.trim() && !moneyValid(form.discount)) found.push("discount");
  if (form.usage === "Other" && !form.usageNote.trim()) found.push("usageNote");
  const payments = filledPayments(form.payments);
  if (payments.some((row) => !moneyValid(row.amount) || Number(row.amount) === 0)) found.push("payments");
  else if (total !== null && paidTotal(payments) > total) found.push("overpaid");
  return found;
}

/** Prefer a blank split over replacing an amount the cashier already entered. */
export function fillRemaining(payments: readonly PaymentRow[], total: number): PaymentRow[] {
  const target = Math.max(0, payments.findIndex(row => !row.amount.trim()));
  const others = paidTotal(payments.filter((_, index) => index !== target));
  const left = Math.max(0, Math.round((total - others) * 100) / 100);
  return payments.map((row, index) => (index === target ? { ...row, amount: left > 0 ? String(left) : "" } : row));
}

/** The server's customer search needs 4 digits of a phone or 2 letters of a name (same rule as the API's `PosCustomerQuery`). */
export function customerSearchReady(text: string): boolean {
  const value = text.trim();
  return /^[\d\s+-]+$/.test(value) ? value.replace(/\D/g, "").length >= 4 : value.length >= 2;
}

/** Picking a past buyer: the phone and its WhatsApp flag become theirs; their other details fill only what the cashier left empty. */
export function withCustomer(form: PosForm, customer: Schemas["PosCustomerView"]): PosForm {
  const keep = (current: string, known: string | null | undefined) => (current.trim() || !known ? current : known);
  const address = customer.address;
  return {
    ...form,
    phone: customer.phone,
    phoneHasWhatsApp: customer.phoneHasWhatsApp,
    name: keep(form.name, customer.name),
    email: keep(form.email, customer.email),
    governorate: keep(form.governorate, address?.governorate),
    area: keep(form.area, address?.area),
    street: keep(form.street, address?.street),
    building: keep(form.building, address?.building),
    landmark: keep(form.landmark, address?.landmark)
  };
}

export type PaymentState =
  | { kind: "unpriced" }
  | { kind: "due"; amount: number }
  | { kind: "settled" }
  | { kind: "over"; amount: number };

/** Where the payment stands against the server's total: nothing to compare yet, money still due, paid in full, or paid too much. */
export function paymentState(total: number | null, paid: number): PaymentState {
  if (total === null) return { kind: "unpriced" };
  const left = Math.round((total - paid) * 100) / 100;
  if (left > 0) return { kind: "due", amount: left };
  return left === 0 ? { kind: "settled" } : { kind: "over", amount: -left };
}

/** A partial response must never enable checkout or leave a previous price on screen. */
export function usablePreview(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const preview = value as Partial<Schemas["PosPreview"]>;
  const money = (amount: unknown) => typeof amount === "number" && Number.isFinite(amount);
  return [preview.total, preview.linesTotal, preview.subtotal, preview.discount, preview.deliveryFee].every(money)
    && (preview.costTotal === null || money(preview.costTotal))
    && (preview.profit === null || money(preview.profit))
    && Array.isArray(preview.warnings) && preview.warnings.every(warning => typeof warning === "string")
    && Array.isArray(preview.lines) && preview.lines.length > 0
    && preview.lines.every(line => line && Number.isInteger(line.quantity) && line.quantity > 0 && money(line.salePrice));
}

/** Compare like-for-like previews. A deliberate change of lines, discount or coupon starts a new quote. */
export function priceContext(request: Schemas["PosSaleRequest"]) {
  return JSON.stringify([request.items, request.discount, request.couponCode]);
}

export function confirmedAmounts(preview: Pick<Schemas["PosPreview"], "subtotal" | "coupon" | "evaluatedPhone">) {
  return {
    previousPhone: preview.evaluatedPhone ?? null,
    expectedSubtotal: preview.subtotal,
    expectedCouponDiscount: preview.coupon?.discount ?? 0
  };
}
