import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type StaffPayrollRosterRow = Schemas["StaffPayrollRosterRow"];
export type StaffSalaryView = Schemas["StaffSalaryView"];
export type StaffSalaryBody = Schemas["StaffSalaryBody"];
export type StaffPayrollPayBody = Schemas["StaffPayrollPayBody"];
export type StaffPayrollPaymentView = Schemas["StaffPayrollPaymentView"];

const api = () => browserApi();

export const fetchPayrollRoster = () =>
  required(unwrap(api().GET("/api/v1/admin/retail/payroll")));

export const upsertStaffSalary = (userId: string, body: StaffSalaryBody, headers: Record<string, string>) =>
  required(unwrap(api().PUT("/api/v1/admin/retail/payroll/{userId}", { params: { path: { userId } }, body, headers })));

export const payStaffSalary = (userId: string, body: StaffPayrollPayBody, headers: Record<string, string>) =>
  required(unwrap(api().POST("/api/v1/admin/retail/payroll/{userId}/pay", { params: { path: { userId } }, body, headers })));

export const fetchStaffPayrollPayments = (userId: string) =>
  required(unwrap(api().GET("/api/v1/admin/retail/payroll/{userId}/payments", { params: { path: { userId } } })));
