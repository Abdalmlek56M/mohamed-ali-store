export type PaymentMethodKey = "cash" | "instaPay" | "wallet" | "bankTransfer" | "card";

export const ALL_PAYMENT_METHODS: readonly PaymentMethodKey[] = [
  "cash",
  "instaPay",
  "wallet",
  "bankTransfer",
  "card"
];

export interface EnabledPaymentFlags {
  cash?: boolean;
  instaPay?: boolean;
  wallet?: boolean;
  bankTransfer?: boolean;
  card?: boolean;
}

/** Returns only the payment methods currently enabled in storefront settings, preserving display order. */
export function enabledPaymentMethods(flags: EnabledPaymentFlags): PaymentMethodKey[] {
  return ALL_PAYMENT_METHODS.filter((key) => Boolean(flags[key]));
}
