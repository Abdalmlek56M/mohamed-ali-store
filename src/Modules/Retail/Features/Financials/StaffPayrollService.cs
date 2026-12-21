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

    // Legacy automatic pay was recorded only as an expense. Project the recorded amount,
    // date and actor without generating another expense or a synthetic vault movement.
    private static IQueryable<StaffPayrollPayment> PaymentHistory(RetailDbContext db)
    {
        var recorded = db.StaffPayrollPayments.AsNoTracking().Select(p => new StaffPayrollPayment
        {
            Id = p.Id, UserAccountId = p.UserAccountId, PayrollMonth = p.PayrollMonth,
            BaseAmount = p.BaseAmount, BonusAmount = p.BonusAmount, DeductionAmount = p.DeductionAmount,
            NetAmount = p.NetAmount, MoneyAccountId = p.MoneyAccountId, ExpenseId = p.ExpenseId, Note = p.Note,
            PaidByUserAccountId = p.PaidByUserAccountId, PaidAtUtc = p.PaidAtUtc
        });
        var legacy = from expense in db.Expenses.AsNoTracking()
                     join salary in db.StaffSalaries on expense.RecurringExpenseId equals salary.RecurringExpenseId
                     where expense.RecurringExpenseId != null &&
                         !db.StaffPayrollPayments.Any(p => p.ExpenseId == expense.Id)
                     select new StaffPayrollPayment
                     {
                         Id = expense.Id, UserAccountId = salary.UserAccountId,
                         PayrollMonth = expense.ExpenseDate.AddDays(1 - expense.ExpenseDate.Day),
                         BaseAmount = expense.Amount, BonusAmount = 0m, DeductionAmount = 0m,
                         NetAmount = expense.Amount, MoneyAccountId = expense.MoneyAccountId, ExpenseId = expense.Id,
                         Note = expense.Note, PaidByUserAccountId = expense.CreatedByUserAccountId, PaidAtUtc = expense.CreatedAtUtc
                     };
        return recorded.Concat(legacy);
    }

    public async Task<IReadOnlyDictionary<Guid, StaffSalaryView>> ListProfilesAsync(TimeZoneInfo businessZone, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var today = BusinessDay.Today(timeProvider, businessZone);
        var yearStart = new DateOnly(today.Year, 1, 1);
        var salaries = await db.StaffSalaries.AsNoTracking().ToListAsync(cancellationToken);
        var payments = await PaymentHistory(db).ToListAsync(cancellationToken);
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
        var payments = await PaymentHistory(db)
            .Where(p => p.UserAccountId == userAccountId)
            .ToListAsync(cancellationToken);
        return ToView(salary, payments, yearStart);
    }

    public async Task<IReadOnlyList<StaffPayrollPaymentView>> ListPaymentsAsync(Guid? userAccountId, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var query = PaymentHistory(db);
        if (userAccountId is Guid id) query = query.Where(p => p.UserAccountId == id);
        return await query.OrderByDescending(p => p.PayrollMonth).ThenByDescending(p => p.PaidAtUtc).Take(200)
            .Select(p => new StaffPayrollPaymentView(p.Id, p.UserAccountId, p.PayrollMonth, p.BaseAmount, p.BonusAmount,
                p.DeductionAmount, p.NetAmount, p.MoneyAccountId, p.ExpenseId, p.Note, p.PaidByUserAccountId, p.PaidAtUtc))
            .ToListAsync(cancellationToken);
    }

    public async Task<StaffSalaryView> UpsertSalaryAsync(Guid userAccountId, StaffSalaryUpsertRequest request, Guid actorId,
        TimeZoneInfo businessZone, CancellationToken cancellationToken = default)
    {
        if (request.BaseMonthlySalary >= 10_000_000_000_000_000m || request.BaseMonthlySalary < 0 || decimal.Round(request.BaseMonthlySalary, 2) != request.BaseMonthlySalary)
            throw new RetailException(400, "Monthly salary must be zero or positive with at most 2 decimals.");
        var payDay = ExpenseRules.DayOfMonth(request.PayDayOfMonth);
        var jobTitle = OrderRules.Optional(request.JobTitle, 120, "Job title");
        var notes = OrderRules.Optional(request.Notes, 500, "Notes");
        var staffLabel = string.IsNullOrWhiteSpace(request.StaffName) ? userAccountId.ToString("N")[..8] : request.StaffName.Trim();

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            // A first-time profile has no row to lock. Serialize only saves for the same employee.
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT pg_advisory_xact_lock(hashtextextended({userAccountId}::text, 909))", cancellationToken);
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM staff_salaries WHERE user_account_id = {userAccountId} FOR UPDATE", cancellationToken);
            if (request.AutoPostMonthly && request.DefaultMoneyAccountId is null)
                throw new RetailException(400, "Select an active payroll account.");
            if (request.DefaultMoneyAccountId is Guid accountId)
            {
                // Use the same order as the posting job: salary, schedule, then account.
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT 1 FROM recurring_expenses WHERE id IN (SELECT recurring_expense_id FROM staff_salaries WHERE user_account_id = {userAccountId}) FOR UPDATE", cancellationToken);
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT 1 FROM money_accounts WHERE id = {accountId} FOR SHARE", cancellationToken);
                if (!await db.MoneyAccounts.AnyAsync(a => a.Id == accountId && (!request.AutoPostMonthly || a.IsActive), cancellationToken))
                    throw new RetailException(404, "The money account was not found.");
            }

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
                    recurring.CreatedByUserAccountId = actorId;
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
            var payments = await PaymentHistory(db).Where(p => p.UserAccountId == userAccountId).ToListAsync(cancellationToken);
            return ToView(salary, payments, yearStart);
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    public async Task<StaffPayrollPaymentView> PaySalaryAsync(Guid userAccountId, StaffPayrollPayRequest request, Guid actorId,
        TimeZoneInfo businessZone, CancellationToken cancellationToken = default)
    {
        if (request.BaseAmount < 0 || request.BonusAmount < 0 || request.DeductionAmount < 0)
            throw new RetailException(400, "Salary amounts cannot be negative.");
        if (request.MoneyAccountId is null)
            throw new RetailException(400, "Select an active payroll account.");
        if (new[] { request.BaseAmount, request.BonusAmount, request.DeductionAmount }
            .Any(a => a >= 10_000_000_000_000_000m || decimal.Round(a, 2) != a))
            throw new RetailException(400, "Invalid payroll amount.");
        var net = request.BaseAmount + request.BonusAmount - request.DeductionAmount;
        if (net >= 10_000_000_000_000_000m) throw new RetailException(400, "Invalid payroll amount.");
        if (net <= 0)
            throw new RetailException(400, "Net salary payout must be greater than zero.");

        var month = ExpenseRules.MonthStart(request.PayrollMonth);
        var noteText = OrderRules.Optional(request.Note, 500, "Note");
        var staffLabel = string.IsNullOrWhiteSpace(request.StaffName) ? userAccountId.ToString("N")[..8] : request.StaffName.Trim();

        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM staff_salaries WHERE user_account_id = {userAccountId} FOR UPDATE", cancellationToken);
            var profile = await db.StaffSalaries.AsNoTracking()
                .SingleOrDefaultAsync(s => s.UserAccountId == userAccountId, cancellationToken);
            if (profile is null || !profile.IsActive)
                throw new RetailException(404, "Active salary profile was not found for this staff member.");

            if (month > ExpenseRules.MonthStart(BusinessDay.Today(timeProvider, businessZone)) ||
                (profile.HiredAt is DateOnly hired && month < ExpenseRules.MonthStart(hired)))
                throw new RetailException(400, "Invalid payroll month.");
            if (profile.BaseMonthlySalary != request.BaseAmount)
                throw new RetailException(409, "Salary changed. Reload the salary profile.");
            if ((request.BonusAmount > 0 || request.DeductionAmount > 0) && string.IsNullOrWhiteSpace(noteText))
                throw new RetailException(400, "Give a reason for the salary adjustment.");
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
            // Match profile setup's lock order: vault before the shared payroll category.
            await EnsureSalaryExpenseTypeAsync(db, now, cancellationToken);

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
        if (await db.ExpenseTypes.AnyAsync(t => t.Name == SalaryCategory && t.IsActive, cancellationToken))
            return;
        // Two different employees can be the store's first scheduled salaries.
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO expense_types (id, name, is_active, sort_order, created_at_utc)
            VALUES ({Guid.CreateVersion7()}, {SalaryCategory}, true,
                    (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM expense_types), {now})
            ON CONFLICT (name) DO UPDATE
            SET is_active = true, row_version = expense_types.row_version + 1
            WHERE NOT expense_types.is_active
            """, cancellationToken);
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
