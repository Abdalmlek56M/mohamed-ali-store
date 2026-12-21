import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canDisbursePayroll, canPaySalary, computeNetPay, currentMonthKey, monthKeyToDateOnly, payFormValid, salaryFormValid, summarizePayroll, toPayBody, toPayForm } from "./payroll-rules.ts";
import type { StaffPayrollRosterRow } from "./payroll-api";

describe("payroll rules", () => {
  it("computes net salary and validates pay forms", () => {
    assert.equal(computeNetPay({ baseAmount: "8500", bonusAmount: "500", deductionAmount: "250" }), 8750);
    const form = { payrollMonth: "2026-12", baseAmount: "8500", bonusAmount: "0", deductionAmount: "0", moneyAccountId: "vault", note: "" };
    assert.equal(payFormValid(form, "2026-12", null), true);
    assert.equal(payFormValid({ ...form, baseAmount: "500", deductionAmount: "600", note: "Adjustment" }, "2026-12", null), false);
    assert.equal(payFormValid({ ...form, payrollMonth: "invalid" }, "2026-12", null), false);
  });

  it("validates salary configuration form", () => {
    assert.equal(salaryFormValid({ jobTitle: "Cashier", baseMonthlySalary: "6000", payDayOfMonth: "1", defaultMoneyAccountId: "", autoPostMonthly: true, hiredAt: "", notes: "", isActive: true }), true);
    assert.equal(salaryFormValid({ jobTitle: "", baseMonthlySalary: "6000", payDayOfMonth: "31", defaultMoneyAccountId: "", autoPostMonthly: false, hiredAt: "", notes: "", isActive: true }), false);
    assert.equal(salaryFormValid({ jobTitle: "", baseMonthlySalary: "-100", payDayOfMonth: "5", defaultMoneyAccountId: "", autoPostMonthly: false, hiredAt: "", notes: "", isActive: true }), false);
  });

  it("uses whole piastres for the preview and request, and requires a real month", () => {
    const form = { payrollMonth: "2026-12", baseAmount: "19.90", bonusAmount: ".11", deductionAmount: ".02", moneyAccountId: "vault", note: "Adjustment" };
    const valid = (patch: Partial<typeof form>) => payFormValid({ ...form, ...patch }, "2026-12", "2026-10-15");
    assert.equal(valid({}), true);
    assert.equal(computeNetPay(form), 19.99);
    assert.deepEqual(toPayBody(form), { payrollMonth: "2026-12-01", baseAmount: 19.9, bonusAmount: 0.11, deductionAmount: 0.02, moneyAccountId: "vault", note: "Adjustment" });
    assert.equal(valid({ bonusAmount: ".005" }), false);
    assert.equal(valid({ baseAmount: "" }), false);
    assert.equal(valid({ moneyAccountId: "" }), false);
    assert.equal(valid({ note: " " }), false);
    assert.equal(valid({ payrollMonth: "2026-13" }), false);
    assert.equal(valid({ payrollMonth: "2027-01" }), false);
    assert.equal(valid({ payrollMonth: "2026-09" }), false);
    assert.equal(valid({ payrollMonth: "2026-10" }), true);
  });

  it("requires all three payroll disbursement permissions", () => {
    const allowed = ["Finance.ManageExpenses", "Finance.Disburse", "Finance.ViewVaults"];
    assert.equal(canDisbursePayroll((permission) => allowed.includes(permission)), true);
    allowed.forEach((missing) => assert.equal(canDisbursePayroll((permission) => allowed.includes(permission) && permission !== missing), false));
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
    const inactive = { ...rows[1]!, isActive: false };
    assert.equal(canPaySalary(rows[1]!), true);
    assert.equal(canPaySalary(inactive), false);
    assert.equal(canPaySalary(rows[2]!), false);
    assert.equal(toPayForm({ ...rows[0]!.salary!, defaultMoneyAccountId: "stored" }, month).moneyAccountId, "");
    assert.equal(summarizePayroll([inactive], month).activeStaffOnPayroll, 0);
  });
});
