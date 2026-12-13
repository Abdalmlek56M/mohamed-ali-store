namespace HardwareStore.Modules.Retail;

public sealed record StaffSalaryUpsertRequest(
    string? StaffName,
    string? JobTitle,
    decimal BaseMonthlySalary,
    int PayDayOfMonth,
    Guid? DefaultMoneyAccountId,
    bool AutoPostMonthly,
    DateOnly? HiredAt,
    string? Notes,
    bool IsActive = true);

public sealed record StaffPayrollPayRequest(
    string? StaffName,
    DateOnly PayrollMonth,
    decimal BaseAmount,
    decimal BonusAmount,
    decimal DeductionAmount,
    Guid? MoneyAccountId,
    string? Note);

public sealed record StaffSalaryView(
    Guid UserAccountId,
    string? JobTitle,
    decimal BaseMonthlySalary,
    int PayDayOfMonth,
    Guid? DefaultMoneyAccountId,
    Guid? RecurringExpenseId,
    bool AutoPostMonthly,
    DateOnly? HiredAt,
    string? Notes,
    bool IsActive,
    DateOnly? LastPaidMonth,
    DateTimeOffset? LastPaidAtUtc,
    decimal PaidThisYear,
    long RowVersion);

public sealed record StaffPayrollPaymentView(
    Guid Id,
    Guid UserAccountId,
    DateOnly PayrollMonth,
    decimal BaseAmount,
    decimal BonusAmount,
    decimal DeductionAmount,
    decimal NetAmount,
    Guid? MoneyAccountId,
    Guid ExpenseId,
    string? Note,
    Guid PaidByUserAccountId,
    DateTimeOffset PaidAtUtc);
