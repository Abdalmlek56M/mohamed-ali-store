export const kinds = ["Broker", "Employee"] as const;
export const bases = ["PurchaseNetPercent", "PurchaseProfitPercent", "SaleFixedAmount", "SaleNetPercent"] as const;
export const statuses = ["Accrued", "Paid", "Reversed", "ReversedAfterPayoutReview"] as const;
export type Basis = typeof bases[number];
export type Kind = typeof kinds[number];

export function canViewCommissions(has: (permission: string) => boolean) {
  return has("Purchasing.View") || has("Finance.ViewReports");
}

export function canManageCommissions(has: (permission: string) => boolean) {
  return has("Purchasing.PostBill") || has("Finance.ManageExpenses");
}

export function canReviewResaleAgreement(has: (permission: string) => boolean) {
  return has("Inventory.View") && canViewCommissions(has) && canManageCommissions(has);
}

export function canRecoverCommission(has: (permission: string) => boolean) {
  return canViewCommissions(has) && has("Finance.VerifyPayment") && has("Finance.ViewVaults");
}

export function hasRecoverableCommission(row: { entryType: string; recoverableAmount: number }) {
  return row.entryType === "Reversal" && row.recoverableAmount > 0;
}

export function isInspectedResale(row: {
  status: string; isManual?: boolean; unitId: string | null; orderId: string | null;
  itemCode?: string | null; inspectionCondition: string | null;
}) {
  return row.status === "Inspected" && !row.isManual && !!row.orderId && !!row.unitId && !!row.itemCode &&
    (row.inspectionCondition === "New" || row.inspectionCondition === "Used" || row.inspectionCondition === "Open Box");
}

export function commissionTerms(basis: Basis, value: string) {
  const amount = Number(value);
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value.trim()) ||
      !Number.isSafeInteger(Math.round(amount * 100)) || amount <= 0) return null;
  if (basis === "SaleFixedAmount") return { ratePercent: null, fixedAmount: amount };
  return amount <= 100 ? { ratePercent: amount, fixedAmount: null } : null;
}

export function costBasis(key: string) {
  return key === "PurchaseNetPercent" || key === "PurchaseProfitPercent";
}

export function canPayCommission(disburse: boolean, filtered: boolean, complete: boolean, due: number) {
  return disburse && !filtered && complete === true && due > 0;
}

export function pendingLines<T extends { remainingQuantity?: number | null; quantity: number }>(lines: T[]) {
  return lines.filter(line => (line.remainingQuantity ?? line.quantity) > 0);
}

export function referenceLabel(value: string) {
  return value.slice(-8).toUpperCase();
}

/** The item code is shared by all units. Keep the unit reference visible even when a code is present. */
export function commissionUnitLabel(unitId: string, itemCode?: string | null) {
  return [itemCode, referenceLabel(unitId)].filter(Boolean).join(" · ");
}

export function searchText(text: string) {
  return text.trim().toLowerCase().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
}

/** Preserve bad input so a typo such as 1e2 is never silently paid as 12. */
export function amountInput(value: string) {
  return value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15)).replace(/[٫,]/g, ".");
}
