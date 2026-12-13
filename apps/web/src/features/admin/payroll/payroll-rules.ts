import type { StaffPayrollPayBody, StaffPayrollRosterRow, StaffSalaryBody, StaffSalaryView } from "./payroll-api";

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
  const amount = Number(form.baseMonthlySalary);
  const day = Number(form.payDayOfMonth);
  return form.baseMonthlySalary.trim() !== ""
    && Number.isFinite(amount) && amount >= 0
    && Number.isInteger(day) && day >= 1 && day <= 28;
}

export function toSalaryBody(form: SalaryFormState): StaffSalaryBody {
  return {
    jobTitle: form.jobTitle.trim() || null,
    baseMonthlySalary: Math.round(Number(form.baseMonthlySalary) * 100) / 100,
    payDayOfMonth: Number.parseInt(form.payDayOfMonth, 10) || 1,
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
    moneyAccountId: salary?.defaultMoneyAccountId ?? "",
    note: ""
  };
}

export function computeNetPay(form: Pick<PayFormState, "baseAmount" | "bonusAmount" | "deductionAmount">): number {
  const base = Number(form.baseAmount) || 0;
  const bonus = Number(form.bonusAmount) || 0;
  const deduction = Number(form.deductionAmount) || 0;
  return Math.round((base + bonus - deduction) * 100) / 100;
}

export function payFormValid(form: PayFormState): boolean {
  const base = Number(form.baseAmount);
  const bonus = Number(form.bonusAmount || "0");
  const deduction = Number(form.deductionAmount || "0");
  return /^\d{4}-\d{2}$/.test(form.payrollMonth)
    && Number.isFinite(base) && base >= 0
    && Number.isFinite(bonus) && bonus >= 0
    && Number.isFinite(deduction) && deduction >= 0
    && computeNetPay(form) > 0;
}

export function toPayBody(form: PayFormState): StaffPayrollPayBody {
  return {
    payrollMonth: monthKeyToDateOnly(form.payrollMonth),
    baseAmount: Math.round((Number(form.baseAmount) || 0) * 100) / 100,
    bonusAmount: Math.round((Number(form.bonusAmount) || 0) * 100) / 100,
    deductionAmount: Math.round((Number(form.deductionAmount) || 0) * 100) / 100,
    moneyAccountId: form.moneyAccountId || null,
    note: form.note.trim() || null
  };
}

export function summarizePayroll(rows: readonly StaffPayrollRosterRow[], monthKey: string): PayrollSummary {
  const expectedDate = monthKeyToDateOnly(monthKey);
  let totalMonthlyCommitted = 0;
  let activeStaffOnPayroll = 0;
  let paidThisMonthCount = 0;

  for (const row of rows) {
    const sal = row.salary;
    if (!sal || !sal.isActive || sal.baseMonthlySalary <= 0) continue;
    activeStaffOnPayroll += 1;
    totalMonthlyCommitted += sal.baseMonthlySalary;
    if (sal.lastPaidMonth && sal.lastPaidMonth >= expectedDate) {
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
