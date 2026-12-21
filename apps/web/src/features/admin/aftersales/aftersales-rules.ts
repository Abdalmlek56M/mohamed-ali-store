import type { BadgeTone } from "@/components/ds/Badge";

export const WARRANTY_STATUSES = ["Active", "Expired", "Void"] as const;
export type WarrantyStatus = (typeof WARRANTY_STATUSES)[number];

export const RETURN_STATUSES = ["PendingInspection", "Inspected", "Rejected"] as const;
export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const RETURN_CATEGORIES = ["Warranty", "Damaged", "NotReceived"] as const;
export type ReturnCategory = (typeof RETURN_CATEGORIES)[number];

export const SUPPLIER_RETURN_SETTLEMENTS = ["RefundToAccount", "DeductFromOwed", "CreditNote"] as const;
export type SupplierReturnSettlement = (typeof SUPPLIER_RETURN_SETTLEMENTS)[number];

/** What the inspector decides for a returned unit: back to stock as one of these conditions, or scrapped. */
export const INSPECTION_CONDITIONS = ["New", "Used", "Open Box", "Scrap"] as const;
export type InspectionCondition = (typeof INSPECTION_CONDITIONS)[number];

export function inspectionConditionKey(value?: string | null) {
  if (value === "Open Box") return "OpenBox";
  if (value === "New" || value === "Used" || value === "Scrap") return value;
  return null;
}

/** A warranty with this many days or fewer left is shown as "ending soon". */
export const ENDING_SOON_DAYS = 30;

/** The server may add statuses later; an unknown one reads as expired rather than crashing the list. */
export function warrantyStatusKey(status: string): WarrantyStatus {
  return (WARRANTY_STATUSES as readonly string[]).includes(status) ? (status as WarrantyStatus) : "Expired";
}

export function returnStatusKey(status: string): ReturnStatus {
  return (RETURN_STATUSES as readonly string[]).includes(status) ? (status as ReturnStatus) : "PendingInspection";
}

export function returnCategoryKey(category: string | null | undefined): ReturnCategory | null {
  if (!category) return null;
  return (RETURN_CATEGORIES as readonly string[]).includes(category) ? (category as ReturnCategory) : null;
}

export function returnCategoryTone(category: string | null | undefined): BadgeTone {
  switch (returnCategoryKey(category)) {
    case "Warranty":
      return "brand";
    case "Damaged":
      return "danger";
    case "NotReceived":
      return "warning";
    default:
      return "neutral";
  }
}

export function supplierSettlementKey(settlement: string): SupplierReturnSettlement | null {
  return (SUPPLIER_RETURN_SETTLEMENTS as readonly string[]).includes(settlement)
    ? (settlement as SupplierReturnSettlement)
    : null;
}

export const endingSoon = (warranty: { status: string; daysLeft: number | null }): boolean =>
  warrantyStatusKey(warranty.status) === "Active" && warranty.daysLeft !== null && warranty.daysLeft <= ENDING_SOON_DAYS;

export function warrantyTone(warranty: { status: string; daysLeft: number | null }): BadgeTone {
  const status = warrantyStatusKey(warranty.status);
  if (status === "Void") return "danger";
  if (status === "Expired") return "neutral";
  return endingSoon(warranty) ? "warning" : "success";
}

export function returnTone(status: string): BadgeTone {
  const key = returnStatusKey(status);
  return key === "Inspected" ? "success" : key === "Rejected" ? "danger" : "warning";
}

/** The agent's (supplier's) warranty and a void one are not extended by the shop; an expired shop warranty can be. */
export const canExtend = (warranty: { status: string }): boolean => warrantyStatusKey(warranty.status) !== "Void";
export const canVoid = (warranty: { status: string }): boolean => warrantyStatusKey(warranty.status) === "Active";

/** Whole months from 1 to 36, as typed; `null` when it is not that. */
export function extendMonths(text: string): number | null {
  const value = Number(text.trim());
  return Number.isInteger(value) && value >= 1 && value <= 36 ? value : null;
}

/** The refund as typed: a number from 0 up to what was paid for the unit (two decimals at most); `null` when it is not that. */
export function refundAmount(text: string, max: number): number | null {
  const trimmed = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= max ? value : null;
}

/** A non-negative refund amount (two decimals at most) when there is no fixed order-line cap. */
export function nonNegativeAmount(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  return Number(trimmed);
}

export const canInspect = (orderReturn: { status: string }): boolean => orderReturn.status === "PendingInspection";

export function canInspectReturn(
  orderReturn: { status: string; refundAmount: number },
  has: (permission: string) => boolean
): boolean {
  return canInspect(orderReturn) && has("Sales.ProcessReturn")
    && (orderReturn.refundAmount <= 0 || (has("Finance.Disburse") && has("Finance.ViewVaults")));
}

export function activeRefundAccounts<T extends { isActive: boolean }>(accounts: readonly T[]): T[] {
  return accounts.filter((account) => account.isActive);
}

/** Only the server knows whether a shipment was cancelled. Never infer rejection from its category. */
export const canRejectReturn = (orderReturn: { status: string; canReject?: boolean }): boolean =>
  canInspect(orderReturn) && orderReturn.canReject === true;
