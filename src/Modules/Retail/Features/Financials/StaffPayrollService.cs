using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Staff salary configuration and monthly payroll disbursement. Every salary payment posts a real
/// <see cref="RetailExpense"/> under the "رواتب" expense category and deducts from the chosen vault via <see cref="ExpensePosting"/>.
/// Enabling <c>AutoPostMonthly</c> keeps a linked <see cref="RecurringExpense"/> in sync so monthly payroll posts automatically.
/// </summary>
public sealed class StaffPayrollService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    public const string SalaryCategory = "رواتب";

    public async Task<IReadOnlyDictionary<Guid, StaffSalaryView>> ListProfilesAsync(TimeZoneInfo businessZone, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var today = BusinessDay.Today(timeProvider, businessZone);
        var yearStart = new DateOnly(today.Year, 1, 1);
        var salaries = await db.StaffSalaries.AsNoTracking().ToListAsync(cancellationToken);
        var payments = await db.StaffPayrollPayments.AsNoTracking().ToListAsync(cancellationToken);
        var byUser = payments.GroupBy(p => p.UserAccountId).ToDictionary(g => g.Key, g => g.ToList());
        return salaries.ToDictionary(s => s.UserAccountId, s => ToView(s, byUser.GetValueOrDefault(s.UserAccountId), yearStart));
    }

    public async Task<StaffSalaryView?> GetProfileAsync(Guid userAccountId, TimeZoneInfo businessZone, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var salary = await db.StaffSalaries.AsNoTracking().SingleOrDefaultAsync(s => s.UserAccountId == userAccountId, cancellationToken);
        if (salary is null) return null;
        var today = BusinessDay.Today(timeProvider, businessZone);
        var yearStart = new DateOnly(today.Year, 1, 1);
        var payments = await db.StaffPayrollPayments.AsNoTracking()
            .Where(p => p.UserAccountId == userAccountId)
            .ToListAsync(cancellationToken);
        return ToView(salary, payments, yearStart);
    }

    public async Task<IReadOnlyList<StaffPayrollPaymentView>> ListPaymentsAsync(Guid? userAccountId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = db.StaffPayrollPayments.AsNoTracking();
        if (userAccountId is Guid id) query = query.Where(p => p.UserAccountId == id);
        return await query.OrderByDescending(p => p.PayrollMonth).ThenByDescending(p => p.PaidAtUtc).Take(200)
            .Select(p => new StaffPayrollPaymentView(p.Id, p.UserAccountId, p.PayrollMonth, p.BaseAmount, p.BonusAmount,
                p.DeductionAmount, p.NetAmount, p.MoneyAccountId, p.ExpenseId, p.Note, p.PaidByUserAccountId, p.PaidAtUtc))
            .ToListAsync(cancellationToken);
    }

    public async Task<StaffSalaryView> UpsertSalaryAsync(Guid userAccountId, StaffSalaryUpsertRequest request, Guid actorId,
        TimeZoneInfo businessZone, CancellationToken cancellationToken = default)
    {
        if (request.BaseMonthlySalary < 0 || decimal.Round(request.BaseMonthlySalary, 2) != request.BaseMonthlySalary)
            throw new RetailException(400, "Monthly salary must be zero or positive with at most 2 decimals.");
        var payDay = ExpenseRules.DayOfMonth(request.PayDayOfMonth);
        var jobTitle = OrderRules.Optional(request.JobTitle, 120, "Job title");
        var notes = OrderRules.Optional(request.Notes, 500, "Notes");
        var staffLabel = string.IsNullOrWhiteSpace(request.StaffName) ? userAccountId.ToString("N")[..8] : request.StaffName.Trim();

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            if (request.DefaultMoneyAccountId is Guid accountId && !await db.MoneyAccounts.AnyAsync(a => a.Id == accountId, cancellationToken))
                throw new RetailException(404, "The money account was not found.");

            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var today = BusinessDay.Today(timeProvider, businessZone);
            var salary = await db.StaffSalaries.SingleOrDefaultAsync(s => s.UserAccountId == userAccountId, cancellationToken);
            if (salary is null)
            {
                salary = new StaffSalary
                {
                    UserAccountId = userAccountId,
                    CreatedAtUtc = now
                };
                db.StaffSalaries.Add(salary);
            }
            salary.JobTitle = jobTitle;
            salary.BaseMonthlySalary = request.BaseMonthlySalary;
            salary.PayDayOfMonth = payDay;
            salary.DefaultMoneyAccountId = request.DefaultMoneyAccountId;
            salary.AutoPostMonthly = request.AutoPostMonthly && request.IsActive && request.BaseMonthlySalary > 0;
            salary.HiredAt = request.HiredAt;
            salary.Notes = notes;
            salary.IsActive = request.IsActive;
            salary.UpdatedAtUtc = now;
            salary.RowVersion++;

            // Sync with RecurringExpenses when AutoPostMonthly is turned on or off.
            if (salary.AutoPostMonthly)
            {
                await EnsureSalaryExpenseTypeAsync(db, now, cancellationToken);
                var note = $"راتب شهري — {staffLabel}" + (jobTitle is not null ? $" ({jobTitle})" : string.Empty);
                RecurringExpense? recurring = salary.RecurringExpenseId is Guid recId
                    ? await db.RecurringExpenses.SingleOrDefaultAsync(r => r.Id == recId, cancellationToken)
                    : null;
                if (recurring is null)
                {
                    recurring = new RecurringExpense
                    {
                        Id = Guid.CreateVersion7(),
                        Category = SalaryCategory,
                        Amount = salary.BaseMonthlySalary,
                        DayOfMonth = salary.PayDayOfMonth,
                        MoneyAccountId = salary.DefaultMoneyAccountId,
                        Note = note,
                        IsActive = true,
                        StartMonth = ExpenseRules.MonthStart(today),
                        CreatedByUserAccountId = actorId,
                        CreatedAtUtc = now
                    };
                    db.RecurringExpenses.Add(recurring);
                    salary.RecurringExpenseId = recurring.Id;
                }
                else
                {
                    recurring.Category = SalaryCategory;
                    recurring.Amount = salary.BaseMonthlySalary;
                    recurring.DayOfMonth = salary.PayDayOfMonth;
                    recurring.MoneyAccountId = salary.DefaultMoneyAccountId;
                    recurring.Note = note;
                    recurring.IsActive = true;
                    recurring.RowVersion++;
                }
            }
            else if (salary.RecurringExpenseId is Guid existingRecId)
            {
                var recurring = await db.RecurringExpenses.SingleOrDefaultAsync(r => r.Id == existingRecId, cancellationToken);
                if (recurring is not null && recurring.IsActive)
                {
                    recurring.IsActive = false;
                    recurring.RowVersion++;
                }
            }

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            var yearStart = new DateOnly(today.Year, 1, 1);
            var payments = await db.StaffPayrollPayments.AsNoTracking().Where(p => p.UserAccountId == userAccountId).ToListAsync(cancellationToken);
            return ToView(salary, payments, yearStart);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<StaffPayrollPaymentView> PaySalaryAsync(Guid userAccountId, StaffPayrollPayRequest request, Guid actorId,
        TimeZoneInfo businessZone, CancellationToken cancellationToken = default)
    {
        if (request.BaseAmount < 0 || request.BonusAmount < 0 || request.DeductionAmount < 0)
            throw new RetailException(400, "Salary amounts cannot be negative.");
        var net = decimal.Round(request.BaseAmount + request.BonusAmount - request.DeductionAmount, 2);
        if (net <= 0)
            throw new RetailException(400, "Net salary payout must be greater than zero.");

        var month = ExpenseRules.MonthStart(request.PayrollMonth);
        var noteText = OrderRules.Optional(request.Note, 500, "Note");
        var staffLabel = string.IsNullOrWhiteSpace(request.StaffName) ? userAccountId.ToString("N")[..8] : request.StaffName.Trim();

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var profile = await db.StaffSalaries.AsNoTracking()
                .SingleOrDefaultAsync(s => s.UserAccountId == userAccountId, cancellationToken);
            if (profile is null || !profile.IsActive)
                throw new RetailException(404, "Active salary profile was not found for this staff member.");

            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM staff_salaries WHERE user_account_id = {userAccountId} FOR UPDATE", cancellationToken);
            if (await db.StaffPayrollPayments.AnyAsync(p => p.UserAccountId == userAccountId && p.PayrollMonth == month, cancellationToken))
                throw new RetailException(409, $"Salary for {month:yyyy-MM} has already been paid for this staff member.");

            if (profile.RecurringExpenseId is Guid recId)
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM recurring_expenses WHERE id = {recId} FOR UPDATE", cancellationToken);
                var recurring = await db.RecurringExpenses.SingleOrDefaultAsync(r => r.Id == recId, cancellationToken);
                if (recurring is not null)
                {
                    var monthEnd = month.AddMonths(1);
                    if (await db.Expenses.AnyAsync(e => e.RecurringExpenseId == recId && e.ExpenseDate >= month && e.ExpenseDate < monthEnd, cancellationToken))
                        throw new RetailException(409, $"Salary for {month:yyyy-MM} was already posted by recurring expenses.");
                    if (recurring.LastPostedMonth is null || recurring.LastPostedMonth < month)
                    {
                        recurring.LastPostedMonth = month;
                        recurring.RowVersion++;
                    }
                }
            }

            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var today = BusinessDay.Today(timeProvider, businessZone);
            await EnsureSalaryExpenseTypeAsync(db, now, cancellationToken);

            var expenseNote = $"راتب شهر {month:yyyy-MM} — {staffLabel}" + (noteText is not null ? $" ({noteText})" : string.Empty);
            if (expenseNote.Length > 1000) expenseNote = expenseNote[..1000];

            var expense = new RetailExpense
            {
                Id = Guid.CreateVersion7(),
                ExpenseDate = today,
                Amount = net,
                Category = SalaryCategory,
                Classification = ExpenseClassification.GeneralOverhead,
                Note = expenseNote,
                MoneyAccountId = request.MoneyAccountId,
                CreatedByUserAccountId = actorId,
                CreatedAtUtc = now
            };
            await ExpensePosting.AddAsync(db, expense, actorId, now, cancellationToken);

            var payment = new StaffPayrollPayment
            {
                Id = Guid.CreateVersion7(),
                UserAccountId = userAccountId,
                PayrollMonth = month,
                BaseAmount = decimal.Round(request.BaseAmount, 2),
                BonusAmount = decimal.Round(request.BonusAmount, 2),
                DeductionAmount = decimal.Round(request.DeductionAmount, 2),
                NetAmount = net,
                MoneyAccountId = expense.MoneyAccountId,
                ExpenseId = expense.Id,
                Note = noteText,
                PaidByUserAccountId = actorId,
                PaidAtUtc = now
            };
            db.StaffPayrollPayments.Add(payment);

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return new StaffPayrollPaymentView(payment.Id, payment.UserAccountId, payment.PayrollMonth, payment.BaseAmount,
                payment.BonusAmount, payment.DeductionAmount, payment.NetAmount, payment.MoneyAccountId, payment.ExpenseId,
                payment.Note, payment.PaidByUserAccountId, payment.PaidAtUtc);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private static async Task EnsureSalaryExpenseTypeAsync(RetailDbContext db, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var existing = await db.ExpenseTypes.SingleOrDefaultAsync(t => t.Name == SalaryCategory, cancellationToken);
        if (existing is null)
        {
            var maxOrder = await db.ExpenseTypes.MaxAsync(t => (int?)t.SortOrder, cancellationToken) ?? 0;
            db.ExpenseTypes.Add(new ExpenseType
            {
                Id = Guid.CreateVersion7(),
                Name = SalaryCategory,
                IsActive = true,
                SortOrder = maxOrder + 1,
                CreatedAtUtc = now
            });
            await db.SaveChangesAsync(cancellationToken);
        }
        else if (!existing.IsActive)
        {
            existing.IsActive = true;
            existing.RowVersion++;
            await db.SaveChangesAsync(cancellationToken);
        }
    }

    private static StaffSalaryView ToView(StaffSalary salary, List<StaffPayrollPayment>? payments, DateOnly yearStart)
    {
        var latest = payments?.OrderByDescending(p => p.PayrollMonth).ThenByDescending(p => p.PaidAtUtc).FirstOrDefault();
        var ytd = payments?.Where(p => p.PayrollMonth >= yearStart).Sum(p => p.NetAmount) ?? 0m;
        return new StaffSalaryView(
            salary.UserAccountId,
            salary.JobTitle,
            salary.BaseMonthlySalary,
            salary.PayDayOfMonth,
            salary.DefaultMoneyAccountId,
            salary.RecurringExpenseId,
            salary.AutoPostMonthly,
            salary.HiredAt,
            salary.Notes,
            salary.IsActive,
            latest?.PayrollMonth,
            latest?.PaidAtUtc,
            decimal.Round(ytd, 2),
            salary.RowVersion);
    }
}
