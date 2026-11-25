export type PaymentMethodKey = "cash" | "instaPay" | "wallet" | "card" | "fawry";

export const ALL_PAYMENT_METHODS: readonly PaymentMethodKey[] = [
  "cash",
  "instaPay",
  "wallet",
  "card",
  "fawry"
];

export interface EnabledPaymentFlags {
  cash?: boolean;
  instaPay?: boolean;
  wallet?: boolean;
  card?: boolean;
  fawry?: boolean;
}

/** Returns only the payment methods currently enabled in storefront settings, preserving display order. */
export function enabledPaymentMethods(flags: EnabledPaymentFlags): PaymentMethodKey[] {
  return ALL_PAYMENT_METHODS.filter((key) => Boolean(flags[key]));
}
