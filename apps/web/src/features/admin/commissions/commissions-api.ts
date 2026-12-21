import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type Beneficiary = Schemas["CommissionBeneficiaryView"];
export type Agreement = Schemas["ItemCommissionAgreementView"];
export type Statement = Schemas["CommissionStatementView"];
export type Proposal = Schemas["ItemCommissionAgreementRequest"];
export type Preview = Schemas["CommissionPreviewView"];
export type Payment = Schemas["CommissionPayoutRequest"];
export type Recovery = Schemas["CommissionRecoveryRequest"];
export type LedgerEntry = Schemas["CommissionLedgerEntryView"];
export type Filters = { agreementId?: string; unitId?: string; from?: string; to?: string; status?: string;
  entriesPage?: number; entriesPageSize?: number; payoutsPage?: number; payoutsPageSize?: number };

const base = "/api/v1/admin/retail/commissions";
const path = (id: string) => ({ params: { path: { id } } });

export const beneficiaries = (signal: AbortSignal, includeInactive = false) =>
  required(unwrap(browserApi().GET(`${base}/beneficiaries`, { params: { query: { includeInactive } }, signal, cache: "no-store" })));

export function saveBeneficiary(body: Schemas["CommissionBeneficiaryRequest"], id?: string) {
  return id
    ? required(unwrap(browserApi().PUT(`${base}/beneficiaries/{id}`, { ...path(id), body })))
    : required(unwrap(browserApi().POST(`${base}/beneficiaries`, { body })));
}

export const agreements = (query: { purchaseId?: string; beneficiaryId?: string; status?: string; page: number; pageSize: number }, signal?: AbortSignal) =>
  required(unwrap(browserApi().GET(`${base}/agreements/paged`, { params: { query }, signal, cache: "no-store" })));

export const preview = (body: Schemas["CommissionPreviewRequest"]) =>
  required(unwrap(browserApi().POST(`${base}/agreements/preview`, { body })));

export const createAgreement = (body: Proposal) =>
  required(unwrap(browserApi().POST(`${base}/agreements`, { body })));

export const cancelAgreement = (item: Agreement) =>
  required(unwrap(browserApi().POST(`${base}/agreements/{id}/cancel`, { ...path(item.id), body: { rowVersion: item.rowVersion, idempotencyKey: item.id } })));

export const statement = (id: string, query: Filters, signal: AbortSignal) =>
  required(unwrap(browserApi().GET(`${base}/beneficiaries/{id}/statement`, {
    params: { path: { id }, query }, signal, cache: "no-store"
  })));

export const pay = (id: string, body: Payment) =>
  required(unwrap(browserApi().POST(`${base}/beneficiaries/{id}/payouts`, { ...path(id), body })));

export const recover = (id: string, entryId: string, body: Recovery, headers: Record<string, string>) =>
  required(unwrap(browserApi().POST(`${base}/beneficiaries/{id}/entries/{entryId}/recoveries`, {
    params: { path: { id, entryId } }, body, headers
  })));
