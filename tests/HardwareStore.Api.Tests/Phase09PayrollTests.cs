using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase09PayrollTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly Guid Actor = Guid.NewGuid();
    private static readonly DateOnly February = new(2026, 2, 1);
    private static readonly DateOnly March = new(2026, 3, 1);
    private static readonly DateOnly April = new(2026, 4, 1);

    [Fact]
    public async Task Automatic_salary_posts_only_the_current_month_and_earlier_months_can_be_paid_manually()
    {
        var env = await CreateAsync(new DateTimeOffset(2026, 2, 16, 10, 0, 0, TimeSpan.Zero), opening: 10_000m);
        await env.ConfigureAsync(auto: true);
        env.Clock.Advance(TimeSpan.FromDays(31));

        Assert.Equal(1, (await env.Retail.Recurring.PostDueAsync(BusinessZone)).Posted);
        Assert.Equal(0, (await env.Retail.Recurring.PostDueAsync(BusinessZone)).Posted);
        var automatic = Assert.Single(await env.Payroll.ListPaymentsAsync(env.StaffId));
        Assert.Equal(March, automatic.PayrollMonth);
        Assert.Equal((4_000m, 0m, 0m, 4_000m),
            (automatic.BaseAmount, automatic.BonusAmount, automatic.DeductionAmount, automatic.NetAmount));

        var older = await env.PayAsync(February, bonus: 200m, deduction: 50m, note: "February adjustment");
        Assert.Equal((4_000m, 200m, 50m, 4_150m), (older.BaseAmount, older.BonusAmount, older.DeductionAmount, older.NetAmount));
        Assert.Equal("February adjustment", older.Note);
        var profile = Assert.IsType<StaffSalaryView>(await env.Payroll.GetProfileAsync(env.StaffId, BusinessZone));
        Assert.Equal(March, profile.LastPaidMonth);
        Assert.Equal(8_150m, profile.PaidThisYear);
        await env.AssertPostingsAsync(1_850m, automatic, older);
    }

    [Fact]
    public async Task Automatic_salary_retries_after_an_insufficient_balance_without_partial_posting()
    {
        var env = await CreateAsync(opening: 3_999m);
        await env.ConfigureAsync(auto: true);

        var blocked = await env.Retail.Recurring.PostDueAsync(BusinessZone);
        Assert.Equal((0, 1), (blocked.Posted, blocked.Blocked));
        await env.AssertPostingsAsync(3_999m);

        await env.Retail.FundAsync(1m);
        Assert.Equal(1, (await env.Retail.Recurring.PostDueAsync(BusinessZone)).Posted);
        Assert.Equal(0, (await env.Retail.Recurring.PostDueAsync(BusinessZone)).Posted);
        var payment = Assert.Single(await env.Payroll.ListPaymentsAsync(env.StaffId));
        Assert.Equal(March, payment.PayrollMonth);
        await env.AssertPostingsAsync(0m, payment);
    }

    [Fact]
    public async Task Enabling_an_automatic_schedule_after_manual_payment_cannot_pay_the_same_month_twice()
    {
        var env = await CreateAsync();
        await env.ConfigureAsync(auto: false);
        var manual = await env.PayAsync(March);

        await env.ConfigureAsync(auto: true);
        Assert.Equal(0, (await env.Retail.Recurring.PostDueAsync(BusinessZone)).Posted);
        Assert.Equal(409, (await Assert.ThrowsAsync<RetailException>(() => env.PayAsync(March))).StatusCode);
        await env.AssertPostingsAsync(6_000m, manual);
    }

    [Fact]
    public async Task Manual_payment_and_automatic_posting_converge_on_a_single_monthly_payment()
    {
        var env = await CreateAsync();
        await env.ConfigureAsync(auto: true);
        var start = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

        async Task<bool> PayManuallyAsync()
        {
            await start.Task;
            try
            {
                await env.PayAsync(March);
                return true;
            }
            catch (RetailException exception) when (exception.StatusCode == 409)
            {
                return false;
            }
        }

        async Task<int> PostAutomaticallyAsync()
        {
            await start.Task;
            return (await env.Retail.Recurring.PostDueAsync(BusinessZone)).Posted;
        }

        var manual = PayManuallyAsync();
        var automatic = PostAutomaticallyAsync();
        start.SetResult();
        await Task.WhenAll(manual, automatic);

        Assert.Equal(1, (await manual ? 1 : 0) + await automatic);
        var payment = Assert.Single(await env.Payroll.ListPaymentsAsync(env.StaffId));
        Assert.Equal(March, payment.PayrollMonth);
        Assert.Equal(4_000m, payment.NetAmount);
        await env.AssertPostingsAsync(6_000m, payment);
    }

    [Fact]
    public async Task Manual_salary_enforces_the_profile_base_adjustment_reason_and_allowed_months()
    {
        var env = await CreateAsync();
        await env.ConfigureAsync(auto: false, hiredAt: new DateOnly(2026, 2, 20));

        await Assert.ThrowsAsync<RetailException>(() => env.PayAsync(March, baseAmount: 4_001m));
        await Assert.ThrowsAsync<RetailException>(() => env.PayAsync(March, bonus: 100m, note: " "));
        await Assert.ThrowsAsync<RetailException>(() => env.PayAsync(March, deduction: 50m));
        await Assert.ThrowsAsync<RetailException>(() => env.PayAsync(April));
        await Assert.ThrowsAsync<RetailException>(() => env.PayAsync(February.AddMonths(-1)));
        await env.AssertPostingsAsync(10_000m);

        var payment = await env.PayAsync(February, deduction: 100m, note: "Agreed deduction");
        Assert.Equal((4_000m, 0m, 100m, 3_900m),
            (payment.BaseAmount, payment.BonusAmount, payment.DeductionAmount, payment.NetAmount));
        await env.AssertPostingsAsync(6_100m, payment);
    }

    [Fact]
    public async Task Salary_requires_an_explicit_active_vault_and_pauses_if_the_scheduled_vault_is_disabled()
    {
        var env = await CreateAsync();
        var inactive = await env.Retail.Money.CreateAsync(new MoneyAccountRequest("Inactive payroll", MoneyAccountKind.Cash,
            OpeningBalance: 10_000m, IsActive: false));
        await env.ConfigureAsync(auto: false);

        await Assert.ThrowsAsync<RetailException>(() =>
            env.Payroll.PaySalaryAsync(env.StaffId, Request(March, null), Actor, BusinessZone));
        await Assert.ThrowsAsync<RetailException>(() =>
            env.Payroll.PaySalaryAsync(env.StaffId, Request(March, inactive.Id), Actor, BusinessZone));
        await Assert.ThrowsAsync<RetailException>(() =>
            env.Payroll.UpsertSalaryAsync(env.StaffId, Profile(true, null), Actor, BusinessZone));
        await Assert.ThrowsAsync<RetailException>(() =>
            env.Payroll.UpsertSalaryAsync(env.StaffId, Profile(true, inactive.Id), Actor, BusinessZone));
        await env.AssertPostingsAsync(10_000m);

        await env.ConfigureAsync(auto: true);
        await env.Retail.Money.CreateAsync(new MoneyAccountRequest("Fallback cash", MoneyAccountKind.Cash,
            OpeningBalance: 10_000m));
        var cash = Assert.Single(await env.Retail.Money.ListAsync(), account => account.Id == env.AccountId);
        await env.Retail.Money.UpdateAsync(cash.Id, new MoneyAccountRequest(cash.Name, cash.Kind, cash.OpeningBalance,
            cash.OpeningDate, IsActive: false, SortOrder: cash.SortOrder, RowVersion: cash.RowVersion));
        Assert.Equal(0, (await env.Retail.Recurring.PostDueAsync(BusinessZone)).Posted);
        await env.AssertPostingsAsync(10_000m);
    }

    [Fact]
    public async Task If_the_month_changes_during_posting_the_previous_month_is_left_for_manual_review()
    {
        var env = await CreateAsync();
        await env.ConfigureAsync(auto: true);
        var result = await env.Retail.Recurring.PostDueAsync(BusinessZone, isActiveStaff: (_, _) =>
        {
            env.Clock.Advance(TimeSpan.FromDays(20));
            return Task.FromResult(true);
        });
        Assert.Equal(0, result.Posted);
        await env.AssertPostingsAsync(10_000m);
    }

    [Fact]
    public async Task Old_salary_expense_appears_once_in_history_without_another_payment()
    {
        var env = await CreateAsync();
        await env.ConfigureAsync(auto: true);
        Assert.Equal(1, (await env.Retail.Recurring.PostDueAsync(BusinessZone)).Posted);
        await using var db = env.ContextFactory.CreateDbContext();
        // Reproduce the pre-09 database shape in this disposable fixture.
        await db.StaffPayrollPayments.ExecuteDeleteAsync();
        var legacy = Assert.Single(await env.Payroll.ListPaymentsAsync(env.StaffId));
        Assert.Equal((March, 4000m), (legacy.PayrollMonth, legacy.NetAmount));
        Assert.Equal(4000m, (await env.Payroll.ListProfilesAsync(BusinessZone))[env.StaffId].PaidThisYear);
        Assert.Equal(409, (await Assert.ThrowsAsync<RetailException>(() => env.PayAsync(March))).StatusCode);
        Assert.Equal(6000m, await env.Retail.BalanceAsync());
        Assert.Empty(await db.StaffPayrollPayments.ToListAsync());
    }

    [Fact]
    public async Task First_concurrent_profile_saves_keep_one_schedule_per_employee_and_one_salary_category()
    {
        var env = await CreateAsync();
        var second = env with { StaffId = Guid.NewGuid() };
        await Task.WhenAll(env.ConfigureAsync(auto: true), second.ConfigureAsync(auto: true), env.ConfigureAsync(auto: true));
        await using var db = env.ContextFactory.CreateDbContext();
        Assert.Equal(2, await db.StaffSalaries.CountAsync());
        Assert.Equal(2, await db.RecurringExpenses.CountAsync());
        Assert.Equal(1, await db.ExpenseTypes.CountAsync(t => t.Name == StaffPayrollService.SalaryCategory && t.IsActive));
        Assert.Equal(2, (await env.Retail.Recurring.PostDueAsync(BusinessZone)).Posted);
        Assert.Equal(2_000m, await env.Retail.BalanceAsync());
    }

    [Fact]
    public async Task Concurrent_vault_deletion_and_manual_profile_save_cannot_leave_a_dangling_reference()
    {
        var env = await CreateAsync();
        var extra = await env.Retail.Money.CreateAsync(new("Unused", MoneyAccountKind.Cash, 0m));
        var chosen = env with { AccountId = extra.Id };
        static async Task<int> AttemptAsync(Func<Task> action)
        {
            try { await action(); return 200; }
            catch (RetailException error) { return error.StatusCode; }
        }
        var results = await Task.WhenAll(AttemptAsync(() => chosen.ConfigureAsync(auto: false)),
            AttemptAsync(() => env.Retail.Money.DeleteAsync(extra.Id)));
        Assert.True(results.SequenceEqual([200, 409]) || results.SequenceEqual([404, 200]));
        await using var db = env.ContextFactory.CreateDbContext();
        Assert.Equal(results[0] == 200, await db.StaffSalaries.AnyAsync(s => s.DefaultMoneyAccountId == extra.Id));
        Assert.Equal(results[0] == 200, await db.MoneyAccounts.AnyAsync(a => a.Id == extra.Id));
    }

    private async Task<PayrollEnvironment> CreateAsync(DateTimeOffset? now = null, decimal opening = 10_000m)
    {
        var clock = new MutableTimeProvider(now ?? new DateTimeOffset(2026, 3, 16, 10, 0, 0, TimeSpan.Zero));
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(clock);
        var account = await retail.FundAsync(opening);
        var contextFactory = new PayrollContextFactory(database.ConnectionString);
        var payroll = new StaffPayrollService(contextFactory, clock);
        return new(clock, retail, payroll, contextFactory, Guid.NewGuid(), account.Id);
    }

    private static StaffSalaryUpsertRequest Profile(bool auto, Guid? accountId, DateOnly? hiredAt = null) =>
        new("Payroll test", "Technician", 4_000m, 15, accountId, auto, hiredAt, Notes: null);

    private static StaffPayrollPayRequest Request(DateOnly month, Guid? accountId, decimal baseAmount = 4_000m,
        decimal bonus = 0m, decimal deduction = 0m, string? note = null) =>
        new("Payroll test", month, baseAmount, bonus, deduction, accountId, note);

    private sealed class PayrollContextFactory(string connectionString) : IDbContextFactory<RetailDbContext>
    {
        public RetailDbContext CreateDbContext() =>
            new(new DbContextOptionsBuilder<RetailDbContext>().UseNpgsql(connectionString).Options);
    }

    private sealed record PayrollEnvironment(MutableTimeProvider Clock, RetailTestServices Retail,
        StaffPayrollService Payroll, PayrollContextFactory ContextFactory, Guid StaffId, Guid AccountId)
    {
        public Task<StaffSalaryView> ConfigureAsync(bool auto, DateOnly? hiredAt = null) =>
            Payroll.UpsertSalaryAsync(StaffId, Profile(auto, AccountId, hiredAt), Actor, BusinessZone);

        public Task<StaffPayrollPaymentView> PayAsync(DateOnly month, decimal baseAmount = 4_000m,
            decimal bonus = 0m, decimal deduction = 0m, string? note = null) =>
            Payroll.PaySalaryAsync(StaffId, Request(month, AccountId, baseAmount, bonus, deduction, note), Actor, BusinessZone);

        public async Task AssertPostingsAsync(decimal expectedBalance, params StaffPayrollPaymentView[] expectedPayments)
        {
            var payments = await Payroll.ListPaymentsAsync(StaffId);
            Assert.Equal(expectedPayments.Select(payment => payment.Id).Order(), payments.Select(payment => payment.Id).Order());
            var account = Assert.Single(await Retail.Money.ListAsync(), account => account.Id == AccountId);
            Assert.Equal(expectedBalance, account.Balance);
            await using var db = ContextFactory.CreateDbContext();
            var expenses = await db.Expenses.AsNoTracking().ToListAsync();
            var movements = await db.MoneyMovements.AsNoTracking().ToListAsync();
            Assert.Equal(payments.Count, expenses.Count);
            Assert.Equal(payments.Count, movements.Count);
            foreach (var payment in payments)
            {
                Assert.Equal(AccountId, payment.MoneyAccountId);
                var expense = Assert.Single(expenses, expense => expense.Id == payment.ExpenseId);
                Assert.Equal(ExpenseClassification.GeneralOverhead, expense.Classification);
                Assert.Equal(payment.NetAmount, expense.Amount);
                var movement = Assert.Single(movements, movement => movement.SourceId == payment.ExpenseId);
                Assert.Equal(AccountId, movement.AccountId);
                Assert.Equal(-payment.NetAmount, movement.Amount);
            }
        }
    }
}
