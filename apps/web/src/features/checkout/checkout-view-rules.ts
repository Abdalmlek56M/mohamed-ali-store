import type { PaymentMethodKey } from "../../components/ui/payment-marks-rules.ts";
import type { PaymentMethod } from "./checkout-request.ts";

/** The payment methods the shop has on, in display order. */
export interface PaymentFlags {
  cash: boolean;
  instaPay: boolean;
  wallet: boolean;
}

const METHODS: readonly { method: PaymentMethod; mark: PaymentMethodKey; flag: keyof PaymentFlags }[] = [
  { method: "CashOnDelivery", mark: "cash", flag: "cash" },
  { method: "InstaPay", mark: "instaPay", flag: "instaPay" },
  { method: "Wallet", mark: "wallet", flag: "wallet" }
];

/** The methods to offer at checkout, each with the payment mark that stands for it. */
export function paymentOptions(payment: PaymentFlags): { method: PaymentMethod; mark: PaymentMethodKey }[] {
  return METHODS.filter(({ flag }) => payment[flag]).map(({ method, mark }) => ({ method, mark }));
}

/** The upfront rules from the owner's settings. */
export interface UpfrontSettings {
  depositThreshold: number;
  depositPercent: number;
  shippingPaidUpfront: boolean;
}

/** What the payment section tells the customer about paying before the order is prepared; each key is a message, in reading order. */
export type UpfrontNote =
  | { key: "pickup" }
  | { key: "shipping" }
  | { key: "deposit"; threshold: number; percent: number }
  | { key: "depositAll"; percent: number }
  | { key: "transfer" }
  | { key: "rest" };

/** Store pickup pays on pickup; delivery may need the shipping, a deposit (all orders or above a threshold), a transfer and the rest in cash. */
export function upfrontNotes(settings: UpfrontSettings, payment: PaymentFlags, pickup: boolean): UpfrontNote[] {
  if (pickup) return [{ key: "pickup" }];
  const deposit = settings.depositPercent > 0;
  if (!settings.shippingPaidUpfront && !deposit) return [];
  const notes: UpfrontNote[] = [];
  if (settings.shippingPaidUpfront) notes.push({ key: "shipping" });
  if (deposit) {
    notes.push(
      settings.depositThreshold > 0
        ? { key: "deposit", threshold: settings.depositThreshold, percent: settings.depositPercent }
        : { key: "depositAll", percent: settings.depositPercent }
    );
  }
  if (payment.instaPay || payment.wallet) notes.push({ key: "transfer" });
  if (payment.cash) notes.push({ key: "rest" });
  return notes;
}

/** What the customer pays in all: the items after the coupon, plus shipping once it is known. */
export function orderTotal(subtotal: number, discount: number, shippingFee: number | null): number {
  return subtotal - discount + (shippingFee ?? 0);
}
