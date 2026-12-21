import type { StaffPayrollPayBody, StaffPayrollRosterRow, StaffSalaryBody, StaffSalaryView } from "./payroll-api";
import { moneyInputPiastres } from "../kit/money-input-rules.ts";

export interface SalaryFormState {
  jobTitle: string;
  baseMonthlySalary: string;
  payDayOfMonth: string;
  defaultMoneyAccountId: string;
  autoPostMonthly: boolean;
  hiredAt: string;
  notes: string;
  isActive: boolean;
}

export interface PayFormState {
  payrollMonth: string; // YYYY-MM
  baseAmount: string;
  bonusAmount: string;
  deductionAmount: string;
  moneyAccountId: string;
  note: string;
}

export interface PayrollSummary {
  totalMonthlyCommitted: number;
  activeStaffOnPayroll: number;
  paidThisMonthCount: number;
  remainingThisMonthCount: number;
}

/** Returns current month as `YYYY-MM` from an ISO/Cairo date string `YYYY-MM-DD`. */
export function currentMonthKey(todayIso: string): string {
  return todayIso.slice(0, 7);
}

/** Converts `YYYY-MM` to API DateOnly `YYYY-MM-01`. */
export function monthKeyToDateOnly(monthKey: string): string {
  return `${monthKey.slice(0, 7)}-01`;
}

export function toSalaryForm(salary: StaffSalaryView | null | undefined): SalaryFormState {
  return {
    jobTitle: salary?.jobTitle ?? "",
    baseMonthlySalary: salary ? String(salary.baseMonthlySalary) : "",
    payDayOfMonth: String(salary?.payDayOfMonth ?? 1),
    defaultMoneyAccountId: salary?.defaultMoneyAccountId ?? "",
    autoPostMonthly: salary?.autoPostMonthly ?? false,
    hiredAt: salary?.hiredAt ?? "",
    notes: salary?.notes ?? "",
    isActive: salary?.isActive ?? true
  };
}

export function salaryFormValid(form: SalaryFormState): boolean {
  const amount = moneyInputPiastres(form.baseMonthlySalary);
  const day = Number(form.payDayOfMonth);
  return amount !== null && /^\d+$/.test(form.payDayOfMonth.trim())
    && Number.isInteger(day) && day >= 1 && day <= 28;
}

export function toSalaryBody(form: SalaryFormState): StaffSalaryBody {
  return {
    jobTitle: form.jobTitle.trim() || null,
    baseMonthlySalary: Number(form.baseMonthlySalary),
    payDayOfMonth: Number(form.payDayOfMonth),
    defaultMoneyAccountId: form.defaultMoneyAccountId || null,
    autoPostMonthly: form.autoPostMonthly,
    hiredAt: form.hiredAt || null,
    notes: form.notes.trim() || null,
    isActive: form.isActive
  };
}

export function toPayForm(salary: StaffSalaryView | null | undefined, monthKey: string): PayFormState {
  return {
    payrollMonth: monthKey,
    baseAmount: salary ? String(salary.baseMonthlySalary) : "",
    bonusAmount: "0",
    deductionAmount: "0",
    moneyAccountId: "",
    note: ""
  };
}

export function computeNetPay(form: Pick<PayFormState, "baseAmount" | "bonusAmount" | "deductionAmount">): number {
  const base = moneyInputPiastres(form.baseAmount);
  const bonus = moneyInputPiastres(form.bonusAmount.trim() || "0");
  const deduction = moneyInputPiastres(form.deductionAmount.trim() || "0");
  if (base === null || bonus === null || deduction === null || !Number.isSafeInteger(base + bonus)) return 0;
  return (base + bonus - deduction) / 100;
}

export function payFormValid(form: PayFormState, currentMonth: string, hiredAt: string | null): boolean {
  const adjustment = (moneyInputPiastres(form.bonusAmount) ?? 0) > 0
    || (moneyInputPiastres(form.deductionAmount) ?? 0) > 0;
  return /^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(form.payrollMonth)
    && form.payrollMonth <= currentMonth
    && (!hiredAt || form.payrollMonth >= currentMonthKey(hiredAt))
    && form.moneyAccountId !== ""
    && (!adjustment || form.note.trim() !== "")
    && computeNetPay(form) > 0;
}

export function toPayBody(form: PayFormState): StaffPayrollPayBody {
  return {
    payrollMonth: monthKeyToDateOnly(form.payrollMonth),
    baseAmount: Number(form.baseAmount),
    bonusAmount: Number(form.bonusAmount),
    deductionAmount: Number(form.deductionAmount),
    moneyAccountId: form.moneyAccountId || null,
    note: form.note.trim() || null
  };
}

export function canPaySalary(row: Pick<StaffPayrollRosterRow, "isActive" | "salary">): boolean {
  return row.isActive && row.salary?.isActive === true;
}

export function canDisbursePayroll(has: (permission: string) => boolean): boolean {
  return has("Finance.ManageExpenses") && has("Finance.Disburse") && has("Finance.ViewVaults");
}

export function summarizePayroll(rows: readonly StaffPayrollRosterRow[], monthKey: string): PayrollSummary {
  const expectedDate = monthKeyToDateOnly(monthKey);
  let totalMonthlyCommitted = 0;
  let activeStaffOnPayroll = 0;
  let paidThisMonthCount = 0;

  for (const row of rows) {
    const sal = row.salary;
    if (!row.isActive || !sal || !sal.isActive || sal.baseMonthlySalary <= 0) continue;
    activeStaffOnPayroll += 1;
    totalMonthlyCommitted += sal.baseMonthlySalary;
    if (sal.lastPaidMonth === expectedDate) {
      paidThisMonthCount += 1;
    }
  }

  return {
    totalMonthlyCommitted: Math.round(totalMonthlyCommitted * 100) / 100,
    activeStaffOnPayroll,
    paidThisMonthCount,
    remainingThisMonthCount: Math.max(0, activeStaffOnPayroll - paidThisMonthCount)
  };
}
