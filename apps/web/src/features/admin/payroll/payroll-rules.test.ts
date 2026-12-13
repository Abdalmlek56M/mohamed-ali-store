import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeNetPay, currentMonthKey, monthKeyToDateOnly, payFormValid, salaryFormValid, summarizePayroll } from "./payroll-rules.ts";
import type { StaffPayrollRosterRow } from "./payroll-api";

describe("payroll rules", () => {
  it("computes net salary and validates pay forms", () => {
    assert.equal(computeNetPay({ baseAmount: "8500", bonusAmount: "500", deductionAmount: "250" }), 8750);
    assert.equal(payFormValid({ payrollMonth: "2026-12", baseAmount: "8500", bonusAmount: "0", deductionAmount: "0", moneyAccountId: "", note: "" }), true);
    assert.equal(payFormValid({ payrollMonth: "2026-12", baseAmount: "500", bonusAmount: "0", deductionAmount: "600", moneyAccountId: "", note: "" }), false);
    assert.equal(payFormValid({ payrollMonth: "invalid", baseAmount: "5000", bonusAmount: "0", deductionAmount: "0", moneyAccountId: "", note: "" }), false);
  });

  it("validates salary configuration form", () => {
    assert.equal(salaryFormValid({ jobTitle: "Cashier", baseMonthlySalary: "6000", payDayOfMonth: "1", defaultMoneyAccountId: "", autoPostMonthly: true, hiredAt: "", notes: "", isActive: true }), true);
    assert.equal(salaryFormValid({ jobTitle: "", baseMonthlySalary: "6000", payDayOfMonth: "31", defaultMoneyAccountId: "", autoPostMonthly: false, hiredAt: "", notes: "", isActive: true }), false);
    assert.equal(salaryFormValid({ jobTitle: "", baseMonthlySalary: "-100", payDayOfMonth: "5", defaultMoneyAccountId: "", autoPostMonthly: false, hiredAt: "", notes: "", isActive: true }), false);
  });

  it("summarizes monthly payroll commitments and paid/remaining staff", () => {
    const month = currentMonthKey("2026-12-13");
    assert.equal(monthKeyToDateOnly(month), "2026-12-01");
    const rows: StaffPayrollRosterRow[] = [
      {
        userAccountId: "u1", fullName: "Ali", email: "a@x.com", phoneNumber: null, isActive: true, roleCodes: ["Cashier"],
        salary: {
          userAccountId: "u1", jobTitle: "Cashier", baseMonthlySalary: 7000, payDayOfMonth: 1,
          defaultMoneyAccountId: null, recurringExpenseId: null, autoPostMonthly: true, hiredAt: null,
          notes: null, isActive: true, lastPaidMonth: "2026-12-01", lastPaidAtUtc: "2026-12-01T10:00:00Z", paidThisYear: 7000, rowVersion: 1
        }
      },
      {
        userAccountId: "u2", fullName: "Omar", email: "o@x.com", phoneNumber: null, isActive: true, roleCodes: ["Stock"],
        salary: {
          userAccountId: "u2", jobTitle: "Technician", baseMonthlySalary: 9500, payDayOfMonth: 5,
          defaultMoneyAccountId: null, recurringExpenseId: null, autoPostMonthly: false, hiredAt: null,
          notes: null, isActive: true, lastPaidMonth: "2026-11-01", lastPaidAtUtc: "2026-11-05T10:00:00Z", paidThisYear: 9500, rowVersion: 1
        }
      },
      {
        userAccountId: "u3", fullName: "Tester", email: "t@x.com", phoneNumber: null, isActive: true, roleCodes: ["Tester"],
        salary: null
      }
    ];
    assert.deepEqual(summarizePayroll(rows, month), {
      totalMonthlyCommitted: 16500,
      activeStaffOnPayroll: 2,
      paidThisMonthCount: 1,
      remainingThisMonthCount: 1
    });
  });
});
