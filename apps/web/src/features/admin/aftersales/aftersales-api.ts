import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type Warranty = Schemas["WarrantyAdminView"];
export type OrderReturn = Schemas["ReturnView"];
export type ReturnLookupCandidate = Schemas["ReturnLookupCandidate"];
export type ManualReturnRequest = Schemas["ManualReturnCreateRequest"];
export type SupplierReturn = Schemas["SupplierReturnView"];
export type SupplierReturnRequest = Schemas["SupplierReturnCreateRequest"];
export type SupplierReturnUnit = Schemas["SupplierReturnUnitCandidate"];

const api = () => browserApi();
const path = (id: string) => ({ params: { path: { id } } });

export interface WarrantyQuery {
  q?: string;
  status?: string;
  page: number;
}

export const fetchWarranties = (query: WarrantyQuery) =>
  required(unwrap(api().GET("/api/v1/admin/retail/warranties", { params: { query } })));

export const extendWarranty = (id: string, months: number, reason: string | null, rowVersion?: number | null) =>
  required(unwrap(api().POST("/api/v1/admin/retail/warranties/{id}/extend", { ...path(id), body: { months, reason, rowVersion: rowVersion ?? null } })));

export const voidWarranty = (id: string, reason: string | null, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/retail/warranties/{id}/void", { ...path(id), body: { reason, rowVersion } })));

export const createReturn = (orderId: string, orderItemId: string, unitId: string, refundAmount: number, reason: string, category?: string | null) =>
  required(unwrap(api().POST("/api/v1/admin/retail/returns", { body: { orderId, orderItemId, unitId, refundAmount, reason, category: category || null } })));

export const fetchReturns = (status: string, category?: string) =>
  required(
    unwrap(
      api().GET("/api/v1/admin/retail/returns", {
        params: { query: { ...(status ? { status } : {}), ...(category ? { category } : {}) } }
      })
    )
  );

export const lookupReturnUnits = (q: string) =>
  required(unwrap(api().GET("/api/v1/admin/retail/returns/lookup", { params: { query: q ? { q } : {} } })));

export const createManualReturn = (body: ManualReturnRequest) =>
  required(unwrap(api().POST("/api/v1/admin/retail/returns/manual", { body })));

export const inspectReturn = (id: string, condition: string, notes: string | null, rowVersion: number, refundAccountId: string | null) =>
  required(unwrap(api().POST("/api/v1/admin/retail/returns/{id}/inspect", { ...path(id), body: { condition, notes, rowVersion, refundAccountId } })));

export const rejectReturn = (id: string, notes: string | null, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/retail/returns/{id}/reject", { ...path(id), body: { notes, rowVersion } })));

export const fetchSupplierReturns = (sellerId?: string, category?: string) =>
  required(
    unwrap(
      api().GET("/api/v1/admin/retail/supplier-returns", {
        params: { query: { ...(sellerId ? { sellerId } : {}), ...(category ? { category } : {}) } }
      })
    )
  );

export const fetchSupplierReturnUnits = (purchaseId?: string, q?: string) =>
  required(
    unwrap(
      api().GET("/api/v1/admin/retail/supplier-returns/units", {
        params: { query: { ...(purchaseId ? { purchaseId } : {}), ...(q ? { q } : {}) } }
      })
    )
  );

export const createSupplierReturn = (body: SupplierReturnRequest) =>
  required(unwrap(api().POST("/api/v1/admin/retail/supplier-returns", { body })));
