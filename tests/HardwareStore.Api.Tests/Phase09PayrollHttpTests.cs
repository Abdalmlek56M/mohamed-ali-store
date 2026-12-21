using System.Net;
using System.Net.Http.Json;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase09PayrollHttpTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string RetailUrl = "/api/v1/admin/retail";
    private const string ClerkEmail = "payroll-clerk@example.test";
    private const string ManageExpenses = "Finance.ManageExpenses";
    private const string Disburse = "Finance.Disburse";
    private const string ViewVaults = "Finance.ViewVaults";
    private static readonly string[] PayrollGrants = [ManageExpenses, Disburse, ViewVaults, "Finance.ViewReports"];
    private static readonly DateOnly February = new(2026, 2, 1);
    private static readonly DateOnly March = new(2026, 3, 1);
    private const decimal OpeningBalance = 10_000m;
    private const decimal MonthlySalary = 4_000m;

    [Theory]
    [InlineData(ManageExpenses)]
    [InlineData(Disburse)]
    [InlineData(ViewVaults)]
    public async Task Manual_payment_and_automatic_schedule_require_each_finance_grant(string missingGrant)
    {
        await using var env = await StartAsync(PayrollGrants.Where(grant => grant != missingGrant).ToArray());
        var stepUp = await AdminApiFactory.StepUpAsync(env.Client, env.Factory, ClerkEmail);

        await env.AssertSalaryUpdateAsync(env.Salary(auto: true), HttpStatusCode.Forbidden, stepUp);
        await env.AssertPaymentAsync(env.Payment(March), HttpStatusCode.Forbidden, stepUp);
        Assert.Null((await env.RosterRowAsync()).Salary);
        Assert.Empty(await env.PaymentsAsync());
    }

    [Fact]
    public async Task Salary_schedule_and_manual_pay_require_step_up_and_explicit_active_vaults()
    {
        await using var env = await StartAsync();
        await env.AssertSalaryUpdateAsync(env.Salary(), HttpStatusCode.OK);
        await env.AssertSalaryUpdateAsync(env.Salary(auto: true), HttpStatusCode.Forbidden);
        await env.AssertPaymentAsync(env.Payment(March), HttpStatusCode.Forbidden);

        var inactive = await env.Database.CreateRetailServices(env.Clock).Money.CreateAsync(
            new MoneyAccountRequest("Inactive payroll vault", MoneyAccountKind.Cash, OpeningBalance, IsActive: false));
        var auto = env.Salary(auto: true);
        var pay = env.Payment(March);
        await env.AssertSalaryUpdateAsync(auto with { DefaultMoneyAccountId = null }, HttpStatusCode.BadRequest,
            await env.StepUpAsync());
        await env.AssertSalaryUpdateAsync(auto with { DefaultMoneyAccountId = inactive.Id }, HttpStatusCode.NotFound,
            await env.StepUpAsync());
        await env.AssertPaymentAsync(pay with { MoneyAccountId = null }, HttpStatusCode.BadRequest, await env.StepUpAsync());
        await env.AssertPaymentAsync(pay with { MoneyAccountId = inactive.Id }, HttpStatusCode.Conflict, await env.StepUpAsync());

        Assert.False((await env.RosterRowAsync()).Salary!.AutoPostMonthly);
        Assert.Empty(await env.PaymentsAsync());
        Assert.Empty(await env.MovementsAsync());
    }

    [Fact]
    public async Task Inactive_staff_cannot_be_paid_or_reenabled_for_automatic_payroll()
    {
        await using var env = await StartAsync();
        await env.AssertSalaryUpdateAsync(env.Salary(auto: true), HttpStatusCode.OK, await env.StepUpAsync());
        await using (var db = env.Database.CreateIdentityContext())
        {
            var staff = await db.UserAccounts.SingleAsync(user => user.Id == env.StaffId);
            staff.IsActive = false;
            await db.SaveChangesAsync();
        }

        Assert.False((await env.RosterRowAsync()).IsActive);
        await env.AssertSalaryUpdateAsync(env.Salary(auto: true), HttpStatusCode.Conflict, await env.StepUpAsync());
        await env.AssertPaymentAsync(env.Payment(March), HttpStatusCode.Conflict, await env.StepUpAsync());
        Assert.Equal(0, (await env.PostDueAsync()).Posted);
        Assert.Empty(await env.PaymentsAsync());
        Assert.Empty(await env.MovementsAsync());
    }

    [Fact]
    public async Task Automatic_payroll_posts_only_the_current_month_and_the_same_salary_cannot_be_paid_twice()
    {
        await using var env = await StartAsync(now: new DateTimeOffset(2026, 2, 14, 10, 0, 0, TimeSpan.Zero));
        await env.AssertSalaryUpdateAsync(env.Salary(auto: true), HttpStatusCode.OK, await env.StepUpAsync());
        await AssertPayrollScheduleCannotBeEditedAsAnExpenseAsync(env);
        Assert.Equal(0, (await env.PostDueAsync()).Posted);

        env.Clock.Advance(TimeSpan.FromDays(30));
        await TestSignIn.SignInAsync(env.Client, env.Factory.Services, ClerkEmail);
        Assert.Equal(1, (await env.PostDueAsync()).Posted);
        var automatic = Assert.Single(await env.PaymentsAsync());
        Assert.Equal(March, automatic.PayrollMonth);
        Assert.Equal(MonthlySalary, automatic.NetAmount);
        await env.AssertPaymentAsync(env.Payment(March), HttpStatusCode.Conflict, await env.StepUpAsync());

        var adjusted = env.Payment(February) with { DeductionAmount = 100m, Note = "Agreed deduction" };
        await env.AssertPaymentAsync(adjusted, HttpStatusCode.OK, await env.StepUpAsync());
        Assert.Equal(0, (await env.PostDueAsync()).Posted);
        var payments = await env.PaymentsAsync();
        Assert.Equal(new[] { March, February }, payments.Select(payment => payment.PayrollMonth));
        Assert.Equal(MonthlySalary - 100m, payments[1].NetAmount);
        Assert.Equal(automatic.Id, payments[0].Id);

        var movements = await env.MovementsAsync();
        Assert.Equal(2, movements.Length);
        Assert.All(payments, payment => Assert.Equal(-payment.NetAmount,
            Assert.Single(movements, movement => movement.SourceId == payment.ExpenseId).Amount));
        var vaults = await env.Client.GetFromJsonAsync<MoneyAccountView[]>($"{RetailUrl}/money/accounts");
        Assert.Equal(2_100m, Assert.Single(vaults!, account => account.Id == env.VaultId).Balance);
    }

    [Fact]
    public async Task Manual_pay_validates_the_salary_basis_adjustment_reason_and_month()
    {
        await using var env = await StartAsync();
        await env.AssertSalaryUpdateAsync(env.Salary() with { HiredAt = February.AddDays(19) }, HttpStatusCode.OK);
        var march = env.Payment(March);
        await env.AssertPaymentAsync(march with { BaseAmount = MonthlySalary + 1m }, HttpStatusCode.Conflict, await env.StepUpAsync());
        await env.AssertPaymentAsync(march with { BonusAmount = 100m }, HttpStatusCode.BadRequest, await env.StepUpAsync());
        await env.AssertPaymentAsync(march with { DeductionAmount = 100m, Note = " " }, HttpStatusCode.BadRequest, await env.StepUpAsync());
        await env.AssertPaymentAsync(env.Payment(March.AddMonths(1)), HttpStatusCode.BadRequest, await env.StepUpAsync());
        await env.AssertPaymentAsync(env.Payment(February.AddMonths(-1)), HttpStatusCode.BadRequest, await env.StepUpAsync());
        Assert.Empty(await env.PaymentsAsync());
        Assert.Empty(await env.MovementsAsync());
    }

    private static async Task AssertPayrollScheduleCannotBeEditedAsAnExpenseAsync(PayrollApi env)
    {
        var scheduleId = (await env.RosterRowAsync()).Salary!.RecurringExpenseId;
        var schedulesUrl = $"{RetailUrl}/recurring-expenses";
        var schedules = await env.Client.GetFromJsonAsync<RecurringExpenseView[]>(schedulesUrl);
        var schedule = Assert.Single(schedules!, item => item.Id == scheduleId);
        Assert.True(schedule.PayrollManaged);
        var edit = new RecurringExpenseRequest(schedule.Category, schedule.Amount + 100m,
            schedule.DayOfMonth, schedule.MoneyAccountId, RowVersion: schedule.RowVersion);
        using var response = await TestSignIn.SendJsonAsync(env.Client, HttpMethod.Put, $"{schedulesUrl}/{schedule.Id}", edit);
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        schedules = await env.Client.GetFromJsonAsync<RecurringExpenseView[]>(schedulesUrl);
        Assert.Equal(schedule, Assert.Single(schedules!, item => item.Id == schedule.Id));
    }

    private async Task<PayrollApi> StartAsync(string[]? grants = null, DateTimeOffset? now = null)
    {
        var database = await fixture.CreateDatabaseAsync();
        await AdminApiFactory.StaffAsync(database, ClerkEmail, grants ?? PayrollGrants);
        var staffId = await AdminApiFactory.StaffAsync(database, "payroll-employee@example.test");
        var clock = new MutableTimeProvider(now ?? new DateTimeOffset(2026, 3, 16, 10, 0, 0, TimeSpan.Zero));
        var vault = await database.CreateRetailServices(clock).FundAsync(OpeningBalance);
        var factory = AdminApiFactory.Create(database.ConnectionString, services =>
        {
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(clock);
        });
        try
        {
            var client = await AdminApiFactory.SignedInAsync(factory, ClerkEmail);
            return new(database, factory, client, clock, staffId, vault.Id);
        }
        catch
        {
            await factory.DisposeAsync();
            throw;
        }
    }

    private sealed record PayrollApi(OwnerBootstrapDatabase Database, IdentityLoginApiFactory Factory,
        HttpClient Client, MutableTimeProvider Clock, Guid StaffId, Guid VaultId) : IAsyncDisposable
    {
        private string PayrollUrl => $"{RetailUrl}/payroll/{StaffId}";

        public StaffSalaryBody Salary(bool auto = false) =>
            new("Technician", MonthlySalary, PayDayOfMonth: 15, DefaultMoneyAccountId: VaultId, AutoPostMonthly: auto);

        public StaffPayrollPayBody Payment(DateOnly month) => new(month, MonthlySalary, MoneyAccountId: VaultId);

        public Task<Dictionary<string, string>> StepUpAsync() => AdminApiFactory.StepUpAsync(Client, Factory, ClerkEmail);

        public async Task AssertSalaryUpdateAsync(StaffSalaryBody body, HttpStatusCode status,
            IDictionary<string, string>? headers = null)
        {
            using var response = await TestSignIn.SendJsonAsync(Client, HttpMethod.Put, PayrollUrl, body, headers);
            Assert.Equal(status, response.StatusCode);
        }

        public async Task AssertPaymentAsync(StaffPayrollPayBody body, HttpStatusCode status,
            IDictionary<string, string>? headers = null)
        {
            using var response = await TestSignIn.PostJsonAsync(Client, $"{PayrollUrl}/pay", body, headers);
            Assert.Equal(status, response.StatusCode);
        }

        public async Task<StaffPayrollRosterRow> RosterRowAsync()
        {
            var roster = await Client.GetFromJsonAsync<StaffPayrollRosterRow[]>($"{RetailUrl}/payroll");
            return Assert.Single(roster!, row => row.UserAccountId == StaffId);
        }

        public async Task<StaffPayrollPaymentView[]> PaymentsAsync() =>
            (await Client.GetFromJsonAsync<StaffPayrollPaymentView[]>($"{PayrollUrl}/payments"))!;

        public async Task<MoneyMovementView[]> MovementsAsync() =>
            (await Client.GetFromJsonAsync<MoneyMovementView[]>($"{RetailUrl}/money/accounts/{VaultId}/movements"))!;

        public async Task<RecurringPostResult> PostDueAsync()
        {
            using var scope = Factory.Services.CreateScope();
            var services = scope.ServiceProvider;
            var identity = services.GetRequiredService<IdentityAdministrationService>();
            return await services.GetRequiredService<RecurringExpenseService>().PostDueAsync(
                services.GetRequiredService<TimeZoneInfo>(), isActiveStaff: identity.IsActiveStaffAsync);
        }

        public async ValueTask DisposeAsync()
        {
            Client.Dispose();
            await Factory.DisposeAsync();
        }
    }
}
