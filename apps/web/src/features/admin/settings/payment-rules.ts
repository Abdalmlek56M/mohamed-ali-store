/** Payment: the deposit rule, shipping upfront, enabled methods and per-method transfer instructions. */
import type { Schemas } from "@mas/api-client";

export type PaymentSettings = Schemas["PaymentSettings"];

type ExtendedPaymentSettings = PaymentSettings & {
  instaPayInstructions?: string | null;
  walletInstructions?: string | null;
  bankTransferEnabled?: boolean;
  bankTransferDetails?: string | null;
  bankTransferInstructions?: string | null;
  transferScreenshotPhone?: string | null;
};

export interface PaymentForm {
  depositRequired: boolean;
  depositThreshold: string;
  depositPercent: string;
  shippingPaidUpfront: boolean;
  cashOnDeliveryEnabled: boolean;
  instaPayEnabled: boolean;
  instaPayAddress: string;
  instaPayInstructions: string;
  walletEnabled: boolean;
  walletNumber: string;
  walletInstructions: string;
  bankTransferEnabled: boolean;
  bankTransferDetails: string;
  bankTransferInstructions: string;
  transferScreenshotPhone: string;
  /** General plain text for the customer who pays by transfer; empty = nothing is shown. */
  transferInstructions: string;
}

/** The server's limit (`PaymentSettings.TransferInstructionsMaxLength`). */
export const TRANSFER_INSTRUCTIONS_MAX = 600;

export const paymentForm = (raw: PaymentSettings): PaymentForm => {
  const value = raw as ExtendedPaymentSettings;
  return {
    depositRequired: value.depositRequired ?? true,
    depositThreshold: String(value.depositThreshold ?? 0),
    depositPercent: String(value.depositPercent ?? 0),
    shippingPaidUpfront: value.shippingPaidUpfront ?? true,
    cashOnDeliveryEnabled: value.cashOnDeliveryEnabled ?? true,
    instaPayEnabled: value.instaPayEnabled ?? false,
    instaPayAddress: value.instaPayAddress ?? "",
    instaPayInstructions: value.instaPayInstructions ?? "",
    walletEnabled: value.walletEnabled ?? false,
    walletNumber: value.walletNumber ?? "",
    walletInstructions: value.walletInstructions ?? "",
    bankTransferEnabled: value.bankTransferEnabled ?? false,
    bankTransferDetails: value.bankTransferDetails ?? "",
    bankTransferInstructions: value.bankTransferInstructions ?? "",
    transferScreenshotPhone: value.transferScreenshotPhone ?? "",
    transferInstructions: value.transferInstructions ?? ""
  };
};

export const paymentValue = (form: PaymentForm): PaymentSettings =>
  ({
    depositRequired: form.depositRequired,
    depositThreshold: form.depositThreshold.trim() === "" ? 0 : Number(form.depositThreshold),
    depositPercent: form.depositPercent.trim() === "" ? 0 : Number(form.depositPercent),
    shippingPaidUpfront: form.shippingPaidUpfront,
    cashOnDeliveryEnabled: form.cashOnDeliveryEnabled,
    instaPayEnabled: form.instaPayEnabled,
    instaPayAddress: form.instaPayAddress.trim() || null,
    instaPayInstructions: form.instaPayInstructions.trim() || null,
    walletEnabled: form.walletEnabled,
    walletNumber: form.walletNumber.trim() || null,
    walletInstructions: form.walletInstructions.trim() || null,
    bankTransferEnabled: form.bankTransferEnabled,
    bankTransferDetails: form.bankTransferDetails.trim() || null,
    bankTransferInstructions: form.bankTransferInstructions.trim() || null,
    transferScreenshotPhone: form.transferScreenshotPhone.trim() || null,
    transferInstructions: form.transferInstructions.trim() || null
  }) as PaymentSettings;
