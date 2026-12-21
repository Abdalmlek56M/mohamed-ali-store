using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Fixed monthly expenses (rent, salaries, internet): each template is posted as a general-overhead expense on its day of the month
/// (business time zone), automatically by the hourly job. A template whose account cannot pay stays due and is retried.
/// </summary>
public sealed class RecurringExpenseService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    private enum Outcome { Posted, Skipped, Blocked }

    public async Task<IReadOnlyList<RecurringExpenseView>> ListAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.RecurringExpenses.AsNoTracking().OrderBy(item => item.Category).ThenBy(item => item.DayOfMonth)
            .Select(item => new { Template = item, Payroll = db.StaffSalaries.Any(s => s.RecurringExpenseId == item.Id) })
            .ToListAsync(cancellationToken);
        return rows.Select(row => View(row.Template) with { PayrollManaged = row.Payroll }).ToList();
    }

    public async Task<RecurringExpenseView> CreateAsync(RecurringExpenseRequest request, Guid actorId, TimeZoneInfo businessZone,
        CancellationToken cancellationToken = default)
    {
        var template = new RecurringExpense
        {
            Id = Guid.CreateVersion7(), Category = string.Empty, CreatedByUserAccountId = actorId,
            StartMonth = ExpenseRules.MonthStart(request.StartMonth ?? Today(businessZone)), CreatedAtUtc = timeProvider.GetUtcNow().ToUniversalTime()
        };
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await ApplyAsync(db, template, request, cancellationToken);
        db.RecurringExpenses.Add(template);
        await db.SaveChangesAsync(cancellationToken);
        return View(template);
    }

    public async Task<RecurringExpenseView> UpdateAsync(Guid id, RecurringExpenseRequest request, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var template = await db.RecurringExpenses.SingleOrDefaultAsync(item => item.Id == id, cancellationToken)
            ?? throw new RetailException(404, "The recurring expense was not found.");
        if (request.RowVersion != template.RowVersion) throw new RetailException(409, "The recurring expense was changed by another user.");
        if (await db.StaffSalaries.AnyAsync(s => s.RecurringExpenseId == id, cancellationToken))
            throw new RetailException(409, "Edit this schedule from payroll.");
        await ApplyAsync(db, template, request, cancellationToken);
        template.RowVersion++;
        await db.SaveChangesAsync(cancellationToken);
        return View(template);
    }

    /// <summary>Posts every month that is due (day reached, not yet posted) for each active template; a template that cannot pay stops and counts as blocked.</summary>
    public async Task<RecurringPostResult> PostDueAsync(TimeZoneInfo businessZone, CancellationToken cancellationToken = default,
        Func<Guid, CancellationToken, Task<bool>>? isActiveStaff = null)
    {
        var today = Today(businessZone);
        var posted = 0;
        var blocked = 0;
        foreach (var template in await ActiveAsync(today, cancellationToken))
            foreach (var date in ExpenseRules.DueDates(template.StartMonth, template.LastPostedMonth, template.DayOfMonth, today))
            {
                var outcome = await PostOneAsync(template.Id, date, businessZone, isActiveStaff, cancellationToken);
                if (outcome == Outcome.Posted) posted++;
                if (outcome != Outcome.Blocked) continue;
                blocked++;
                break;
            }
        return new RecurringPostResult(posted, blocked);
    }

    /// <summary>How many active templates have a month waiting to be posted (the dashboard shows it).</summary>
    public async Task<int> CountDueAsync(TimeZoneInfo businessZone, CancellationToken cancellationToken = default)
    {
        var today = Today(businessZone);
        return (await ActiveAsync(today, cancellationToken))
            .Count(item => ExpenseRules.DueDates(item.StartMonth, item.LastPostedMonth, item.DayOfMonth, today).Count > 0);
    }

    private async Task<Outcome> PostOneAsync(Guid templateId, DateOnly date, TimeZoneInfo businessZone,
        Func<Guid, CancellationToken, Task<bool>>? isActiveStaff, CancellationToken cancellationToken)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            // Manual pay and schedule changes also lock the employee before the schedule.
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT 1 FROM staff_salaries WHERE recurring_expense_id = {templateId} FOR UPDATE", cancellationToken);
            var salary = await db.StaffSalaries.SingleOrDefaultAsync(s => s.RecurringExpenseId == templateId, cancellationToken);
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM recurring_expenses WHERE id = {templateId} FOR UPDATE", cancellationToken);
            var template = await db.RecurringExpenses.SingleAsync(item => item.Id == templateId, cancellationToken);
            var month = ExpenseRules.MonthStart(date);
            if (!template.IsActive || template.LastPostedMonth >= month || template.StartMonth > month ||
                template.DayOfMonth != date.Day) return Outcome.Skipped;
            if (salary is not null)
            {
                var today = Today(businessZone);
                if (month != ExpenseRules.MonthStart(today) || !salary.IsActive || !salary.AutoPostMonthly ||
                    salary.HiredAt > today) return Outcome.Skipped;
                if (salary.DefaultMoneyAccountId is null || salary.DefaultMoneyAccountId != template.MoneyAccountId ||
                    salary.BaseMonthlySalary != template.Amount || salary.PayDayOfMonth != template.DayOfMonth ||
                    (isActiveStaff is not null && !await isActiveStaff(salary.UserAccountId, cancellationToken)))
                    return Outcome.Blocked;
                if (await db.StaffPayrollPayments.AnyAsync(p => p.UserAccountId == salary.UserAccountId &&
                    p.PayrollMonth == month, cancellationToken))
                {
                    template.LastPostedMonth = month;
                    template.RowVersion++;
                    await db.SaveChangesAsync(cancellationToken);
                    await transaction.CommitAsync(cancellationToken);
                    return Outcome.Skipped;
                }
            }
            var now = timeProvider.GetUtcNow().ToUniversalTime();
            var expense = new RetailExpense
            {
                Id = Guid.CreateVersion7(), ExpenseDate = date, Amount = template.Amount, Category = template.Category,
                Classification = ExpenseClassification.GeneralOverhead, Note = template.Note, MoneyAccountId = template.MoneyAccountId,
                RecurringExpenseId = template.Id, CreatedByUserAccountId = template.CreatedByUserAccountId, CreatedAtUtc = now
            };
            await ExpensePosting.AddAsync(db, expense, template.CreatedByUserAccountId, now, cancellationToken);
            // The vault may have been locked across midnight. No changes have been saved yet.
            if (salary is not null && month != ExpenseRules.MonthStart(Today(businessZone))) return Outcome.Skipped;
            if (salary is not null)
                db.StaffPayrollPayments.Add(new StaffPayrollPayment
                {
                    Id = Guid.CreateVersion7(), UserAccountId = salary.UserAccountId, PayrollMonth = month,
                    BaseAmount = expense.Amount, NetAmount = expense.Amount, MoneyAccountId = expense.MoneyAccountId,
                    ExpenseId = expense.Id, PaidByUserAccountId = template.CreatedByUserAccountId, PaidAtUtc = now
                });
            template.LastPostedMonth = month;
            template.RowVersion++;
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return Outcome.Posted;
        }
        catch (RetailException)
        {
            await transaction.RollbackQuietlyAsync();
            return Outcome.Blocked;
        }
        catch (DbUpdateException exception) when (exception is DbUpdateConcurrencyException || exception.IsUniqueViolation())
        {
            await transaction.RollbackQuietlyAsync();
            return Outcome.Skipped;
        }
        catch { await transaction.RollbackQuietlyAsync(); throw; }
    }

    private async Task<List<RecurringExpense>> ActiveAsync(DateOnly today, CancellationToken cancellationToken)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var active = await db.RecurringExpenses.AsNoTracking().Where(item => item.IsActive)
            .OrderBy(item => item.CreatedAtUtc)
            .Select(item => new { Template = item, Payroll = db.StaffSalaries.Any(s => s.RecurringExpenseId == item.Id) })
            .ToListAsync(cancellationToken);
        // Limit both the due indicator and the job to this month for payroll only.
        // The tracked schedule is checked again under lock and its true start date is never overwritten.
        var month = ExpenseRules.MonthStart(today);
        foreach (var row in active)
            if (row.Payroll && row.Template.StartMonth < month) row.Template.StartMonth = month;
        return active.Select(row => row.Template).ToList();
    }

    private static async Task ApplyAsync(RetailDbContext db, RecurringExpense template, RecurringExpenseRequest request, CancellationToken cancellationToken)
    {
        var types = (await db.ExpenseTypes.AsNoTracking().Where(item => item.IsActive).Select(item => item.Name).ToListAsync(cancellationToken)).ToHashSet();
        template.Category = ExpenseRules.Category(request.Category, types);
        template.Amount = ExpenseRules.Amount(request.Amount);
        template.DayOfMonth = ExpenseRules.DayOfMonth(request.DayOfMonth);
        template.Note = OrderRules.Optional(request.Note, 1000, "Note");
        template.IsActive = request.IsActive;
        if (request.MoneyAccountId is Guid accountId && !await db.MoneyAccounts.AnyAsync(item => item.Id == accountId, cancellationToken))
            throw new RetailException(404, "The money account was not found.");
        template.MoneyAccountId = request.MoneyAccountId;
    }

    private DateOnly Today(TimeZoneInfo zone) => BusinessDay.Today(timeProvider, zone);

    private static RecurringExpenseView View(RecurringExpense item) => new(item.Id, item.Category, item.Amount, item.DayOfMonth,
        item.MoneyAccountId, item.Note, item.IsActive, item.StartMonth, item.LastPostedMonth, item.CreatedAtUtc, item.RowVersion);
}
