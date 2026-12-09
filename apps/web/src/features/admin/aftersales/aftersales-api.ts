import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type Warranty = Schemas["WarrantyAdminView"];
export type OrderReturn = Schemas["ReturnView"];

const api = () => browserApi();
const path = (id: string) => ({ params: { path: { id } } });

export interface WarrantyQuery {
  q?: string;
  status?: string;
  page: number;
}

export const fetchWarranties = (query: WarrantyQuery) =>
  required(unwrap(api().GET("/api/v1/admin/retail/warranties", { params: { query } })));

export const extendWarranty = (id: string, months: number, reason: string | null) =>
  required(unwrap(api().POST("/api/v1/admin/retail/warranties/{id}/extend", { ...path(id), body: { months, reason } })));

export const voidWarranty = (id: string, reason: string | null, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/retail/warranties/{id}/void", { ...path(id), body: { reason, rowVersion } })));

export const createReturn = (orderId: string, orderItemId: string, unitId: string, refundAmount: number, reason: string) =>
  required(unwrap(api().POST("/api/v1/admin/retail/returns", { body: { orderId, orderItemId, unitId, refundAmount, reason } })));

export const fetchReturns = (status: string) =>
  required(unwrap(api().GET("/api/v1/admin/retail/returns", { params: { query: status ? { status } : {} } })));

export const inspectReturn = (id: string, condition: string, notes: string | null, rowVersion: number, refundAccountId: string | null) =>
  required(unwrap(api().POST("/api/v1/admin/retail/returns/{id}/inspect", { ...path(id), body: { condition, notes, rowVersion, refundAccountId } })));

export const rejectReturn = (id: string, notes: string | null, rowVersion: number) =>
  required(unwrap(api().POST("/api/v1/admin/retail/returns/{id}/reject", { ...path(id), body: { notes, rowVersion } })));
