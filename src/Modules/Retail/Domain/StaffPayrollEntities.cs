namespace HardwareStore.Modules.Retail;

/// <summary>
/// Per-staff salary configuration keyed by the Identity <c>UserAccountId</c> (no cross-module FK).
/// When <see cref="AutoPostMonthly"/> is enabled, a linked <see cref="RecurringExpense"/> posts the monthly salary automatically.
/// </summary>
public sealed class StaffSalary
{
    public Guid UserAccountId { get; set; }
    public string? JobTitle { get; set; }
    public decimal BaseMonthlySalary { get; set; }
    public int PayDayOfMonth { get; set; } = 1;
    public Guid? DefaultMoneyAccountId { get; set; }
    public Guid? RecurringExpenseId { get; set; }
    public bool AutoPostMonthly { get; set; }
    public DateOnly? HiredAt { get; set; }
    public string? Notes { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public long RowVersion { get; set; } = 1;
}

/// <summary>One disbursed monthly salary payment linked directly to a <see cref="RetailExpense"/> and vault movement.</summary>
public sealed class StaffPayrollPayment
{
    public Guid Id { get; set; }
    public Guid UserAccountId { get; set; }
    /// <summary>First day of the payroll month (e.g. 2026-12-01).</summary>
    public DateOnly PayrollMonth { get; set; }
    public decimal BaseAmount { get; set; }
    public decimal BonusAmount { get; set; }
    public decimal DeductionAmount { get; set; }
    public decimal NetAmount { get; set; }
    public Guid? MoneyAccountId { get; set; }
    public Guid ExpenseId { get; set; }
    public string? Note { get; set; }
    public Guid PaidByUserAccountId { get; set; }
    public DateTimeOffset PaidAtUtc { get; set; }
}
