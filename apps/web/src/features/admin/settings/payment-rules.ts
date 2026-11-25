/** Payment: the deposit rule, shipping upfront and the enabled methods. */
import type { Schemas } from "@mas/api-client";

export type PaymentSettings = Schemas["PaymentSettings"];

export interface PaymentForm {
  depositRequired: boolean;
  depositThreshold: string;
  depositPercent: string;
  shippingPaidUpfront: boolean;
  cashOnDeliveryEnabled: boolean;
  instaPayEnabled: boolean;
  instaPayAddress: string;
  walletEnabled: boolean;
  walletNumber: string;
  /** Plain text for the customer who pays by transfer; empty = nothing is shown. */
  transferInstructions: string;
}

/** The server's limit (`PaymentSettings.TransferInstructionsMaxLength`). */
export const TRANSFER_INSTRUCTIONS_MAX = 600;

export const paymentForm = (value: PaymentSettings): PaymentForm => ({
  depositRequired: value.depositRequired ?? true,
  depositThreshold: String(value.depositThreshold ?? 0),
  depositPercent: String(value.depositPercent ?? 0),
  shippingPaidUpfront: value.shippingPaidUpfront ?? true,
  cashOnDeliveryEnabled: value.cashOnDeliveryEnabled ?? true,
  instaPayEnabled: value.instaPayEnabled ?? false,
  instaPayAddress: value.instaPayAddress ?? "",
  walletEnabled: value.walletEnabled ?? false,
  walletNumber: value.walletNumber ?? "",
  transferInstructions: value.transferInstructions ?? ""
});

export const paymentValue = (form: PaymentForm): PaymentSettings => ({
  depositRequired: form.depositRequired,
  depositThreshold: form.depositThreshold.trim() === "" ? 0 : Number(form.depositThreshold),
  depositPercent: form.depositPercent.trim() === "" ? 0 : Number(form.depositPercent),
  shippingPaidUpfront: form.shippingPaidUpfront,
  cashOnDeliveryEnabled: form.cashOnDeliveryEnabled,
  instaPayEnabled: form.instaPayEnabled,
  instaPayAddress: form.instaPayAddress.trim() || null,
  walletEnabled: form.walletEnabled,
  walletNumber: form.walletNumber.trim() || null,
  transferInstructions: form.transferInstructions.trim() || null
});
