using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 06 Addendum Package 2 (P06-DEC-03 أ):
/// Deposit waiver and payment waiver restricted strictly to Owner + Step-Up + reason + audit;
/// deposit waiver lowers upfront gate only (shipping & debt stay); payment waiver requires PaidAmount == 0
/// (500 paid on 2000 order -> 409 PAYMENT_ALREADY_COLLECTED, 1500 stays due); concurrent payment vs waiver;
/// and waived completed order reports 0 sales / 0 treasury / 0 commissions / -COGS real loss.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase06AddendumPackage2WaiversTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private sealed class Env(OwnerBootstrapDatabase database, IdentityLoginApiFactory factory, MutableTimeProvider clock) : IAsyncDisposable
    {
        private readonly List<HttpClient> _clients = [];
        public OwnerBootstrapDatabase Database { get; } = database;
        public IdentityLoginApiFactory Factory { get; } = factory;
        public MutableTimeProvider Clock { get; } = clock;
        public RetailTestServices Retail { get; } = database.CreateRetailServices(clock);
        public Guid OwnerId { get; private set; }
        public HttpClient Owner { get; private set; } = null!;
        public HttpClient FinanceStaff { get; private set; } = null!;
        public Guid CashAccountId { get; private set; }

        public static async Task<Env> StartAsync(OwnerBootstrapPostgreSqlFixture fixture)
        {
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 20, 10, 0, 0, TimeSpan.Zero));
            var database = await fixture.CreateDatabaseAsync();
            var factory = AdminApiFactory.Create(database.ConnectionString, services =>
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(clock);
            });
            var env = new Env(database, factory, clock);
            await env.BootstrapAsync();
            return env;
        }

        private async Task BootstrapAsync()
        {
            OwnerId = await EmailCodeSignInTests.CreateAccountAsync(Database, "p06a-p2-owner@example.test", verified: true, active: true,
                roleCode: "Owner", HardwareStore.Modules.Identity.Authorization.PermissionCatalog.All.ToArray());
            // Custom role holding Finance.VerifyPayment + broad finance/sales permissions (NOT Owner!)
            await AdminApiFactory.StaffAsync(Database, "p06a-p2-finance@example.test",
                "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.CompleteOrder", "Sales.ViewCustomerContact",
                "Finance.VerifyPayment", "Finance.Disburse", "Finance.ViewVaults", "Finance.ViewReports");

            Owner = await AdminApiFactory.SignedInAsync(Factory, "p06a-p2-owner@example.test");
            FinanceStaff = await AdminApiFactory.SignedInAsync(Factory, "p06a-p2-finance@example.test");
            _clients.AddRange([Owner, FinanceStaff]);

            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط", "Terms", "نص", "Body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, OwnerId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Shipping with { DefaultFee = 100m, FreeShippingEnabled = false }, current.RowVersion, OwnerId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Payment with
            {
                ShippingPaidUpfront = true,
                DepositRequired = true,
                DepositThreshold = 1000m,
                DepositPercent = 10m
            }, current.RowVersion, OwnerId);

            await using var db = await Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
            CashAccountId = (await db.MoneyAccounts.AsNoTracking().FirstAsync(a => a.Kind == MoneyAccountKind.Cash && a.IsActive)).Id;
        }

        public HttpClient NewAnonymousClient()
        {
            var client = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(client);
            return client;
        }

        public Task<Dictionary<string, string>> StepUpAsync(HttpClient client, string email) =>
            AdminApiFactory.StepUpAsync(client, Factory, email);

        public async Task<OrderView> ReloadAsync(Guid id) =>
            (await Retail.Orders.GetAdminOrderDetailAsync(id, false)).Order;

        public async Task<decimal> AccountBalanceAsync(Guid accountId)
        {
            await using var db = await Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
            var acc = await db.MoneyAccounts.AsNoTracking().SingleAsync(a => a.Id == accountId);
            var sum = await db.MoneyMovements.AsNoTracking().Where(m => m.AccountId == accountId).SumAsync(m => (decimal?)m.Amount) ?? 0m;
            return decimal.Round(acc.OpeningBalance + sum, 2);
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    [Fact]
    public async Task Waivers_are_owner_only_with_stepup_and_audit_while_finance_verify_payment_custom_role_is_forbidden()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A P2 GPU", "New", 2, 1200m, 2000m));
        await env.Retail.PublishAsync(item);

        var guest = env.NewAnonymousClient();
        using var createResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Waiver Auth Buyer", phone = "01011112233", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "C", area = "Maadi", street = "Road 9" },
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, createResp.StatusCode);
        var orderId = (await createResp.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var order = await env.ReloadAsync(orderId);
        // Total = 2100 (2000 item + 100 shipping), Deposit = 200, Upfront = 300
        Assert.Equal(2100m, order.Total);
        Assert.Equal(100m, order.DeliveryFee);
        Assert.Equal(200m, order.DepositAmount);
        Assert.Equal(300m, order.UpfrontAmount);

        // Custom role WITH Finance.VerifyPayment + valid Step-Up -> 403 Forbidden on BOTH deposit/waive and payment/waive!
        using (var staffDep = await TestSignIn.PostJsonAsync(env.FinanceStaff, $"/api/v1/admin/retail/orders/{orderId}/deposit/waive",
            new { reason = "Staff attempting deposit waiver", rowVersion = order.RowVersion },
            await env.StepUpAsync(env.FinanceStaff, "p06a-p2-finance@example.test")))
            Assert.Equal(HttpStatusCode.Forbidden, staffDep.StatusCode);

        using (var staffPay = await TestSignIn.PostJsonAsync(env.FinanceStaff, $"/api/v1/admin/retail/orders/{orderId}/payment/waive",
            new { reason = "Staff attempting payment waiver", rowVersion = order.RowVersion },
            await env.StepUpAsync(env.FinanceStaff, "p06a-p2-finance@example.test")))
            Assert.Equal(HttpStatusCode.Forbidden, staffPay.StatusCode);

        // Owner WITHOUT Step-Up -> 403 Forbidden on BOTH routes
        using (var noSuDep = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{orderId}/deposit/waive",
            new { reason = "Owner without step-up", rowVersion = order.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, noSuDep.StatusCode);

        using (var noSuPay = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{orderId}/payment/waive",
            new { reason = "Owner without step-up", rowVersion = order.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, noSuPay.StatusCode);

        // Owner WITH Step-Up -> 200 OK on deposit/waive; lowers upfront gate ONLY (shipping 100 + full total 2100 stay!)
        using (var ownerDep = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{orderId}/deposit/waive",
            new { reason = "Owner approved VIP deposit waiver", rowVersion = order.RowVersion },
            await env.StepUpAsync(env.Owner, "p06a-p2-owner@example.test")))
        {
            Assert.Equal(HttpStatusCode.OK, ownerDep.StatusCode);
            order = (await ownerDep.Content.ReadFromJsonAsync<OrderView>())!;
        }
        Assert.Equal(0m, order.DepositAmount);
        Assert.Equal(100m, order.DeliveryFee);
        Assert.Equal(100m, order.UpfrontAmount);
        Assert.Equal(100m, order.UpfrontDue);
        Assert.Equal(2100m, order.Total);
        Assert.Equal(2100m, order.Remaining);
        Assert.True(order.PaymentRequired);
        Assert.Equal(PaymentStatus.Unpaid, order.PaymentStatus);

        // Owner WITH Step-Up on 0-paid order -> 200 OK on payment/waive + audit_entries recorded
        using (var ownerPay = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{orderId}/payment/waive",
            new { reason = "Owner complimentary replacement", rowVersion = order.RowVersion },
            await env.StepUpAsync(env.Owner, "p06a-p2-owner@example.test")))
        {
            Assert.Equal(HttpStatusCode.OK, ownerPay.StatusCode);
            order = (await ownerPay.Content.ReadFromJsonAsync<OrderView>())!;
        }
        Assert.False(order.PaymentRequired);
        Assert.Equal(PaymentStatus.Waived, order.PaymentStatus);
        Assert.Equal(0m, order.Remaining);
        Assert.Equal(0m, order.UpfrontDue);
        Assert.Equal(env.OwnerId, order.PaymentWaivedByUserAccountId);
        Assert.Equal("Owner complimentary replacement", order.PaymentWaiverReason);

        await using var auditDb = await env.Factory.Services.GetRequiredService<IDbContextFactory<SecurityAuditDbContext>>().CreateDbContextAsync();
        var changes = await auditDb.AuditEntries.AsNoTracking()
            .Where(a => a.Entity == "store_orders" && a.EntityId == orderId.ToString())
            .Select(a => a.Changes)
            .ToListAsync();
        Assert.Contains(changes, c => c.Contains("DepositAmount", StringComparison.Ordinal));
        Assert.Contains(changes, c => c.Contains("PaymentWaiverReason", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Payment_waiver_rejects_partial_payment_500_of_2000_leaving_1500_due_and_preserves_existing_guards()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A P2 SSD", "New", 2, 1000m, 2000m));
        await env.Retail.PublishAsync(item);

        // Order of 2000 (Pickup) with 500 collected -> remaining 1500
        var guest = env.NewAnonymousClient();
        using var createResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Partial Paid Buyer", phone = "01022223344", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, createResp.StatusCode);
        var orderId = (await createResp.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var order = await env.ReloadAsync(orderId);
        Assert.Equal(2000m, order.Total);

        using (var payResp = await TestSignIn.PostJsonAsync(env.FinanceStaff, $"/api/v1/admin/retail/orders/{orderId}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 500m, moneyAccountId = env.CashAccountId, rowVersion = order.RowVersion }))
        {
            Assert.Equal(HttpStatusCode.OK, payResp.StatusCode);
            order = (await payResp.Content.ReadFromJsonAsync<OrderView>())!;
        }
        Assert.Equal(500m, order.PaidAmount);
        Assert.Equal(1500m, order.Remaining);

        // Owner tries to waive payment after 500 was collected -> 409 PAYMENT_ALREADY_COLLECTED; 1500 stays due!
        using (var waivePartial = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{orderId}/payment/waive",
            new { reason = "Trying to waive remaining 1500", rowVersion = order.RowVersion },
            await env.StepUpAsync(env.Owner, "p06a-p2-owner@example.test")))
        {
            Assert.Equal(HttpStatusCode.Conflict, waivePartial.StatusCode);
            using var doc = JsonDocument.Parse(await waivePartial.Content.ReadAsStringAsync());
            Assert.Equal("PAYMENT_ALREADY_COLLECTED", doc.RootElement.GetProperty("code").GetString());
        }
        var reloaded = await env.ReloadAsync(orderId);
        Assert.Equal(500m, reloaded.PaidAmount);
        Assert.Equal(1500m, reloaded.Remaining);
        Assert.Equal(PaymentStatus.Unpaid, reloaded.PaymentStatus);
        Assert.Null(reloaded.PaymentWaivedAtUtc);

        // Existing guard: Cancelled order cannot be waived (409)
        using var create2 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Cancelled Buyer", phone = "01022223355", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var ord2Id = (await create2.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var ord2 = await env.ReloadAsync(ord2Id);
        using (var canc = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{ord2Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = ord2.RowVersion }))
            ord2 = (await canc.Content.ReadFromJsonAsync<OrderView>())!;
        using (var waiveCanc = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{ord2Id}/payment/waive",
            new { reason = "Trying to waive cancelled order", rowVersion = ord2.RowVersion },
            await env.StepUpAsync(env.Owner, "p06a-p2-owner@example.test")))
            Assert.Equal(HttpStatusCode.Conflict, waiveCanc.StatusCode);
    }

    [Fact]
    public async Task Concurrent_payment_vs_waive_is_linearizable_and_waived_completed_order_has_zero_sales_treasury_commissions_and_real_cost_loss()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A P2 Board", "New", 2, 1200m, 2000m));
        await env.Retail.PublishAsync(item);
        var units = (await env.Retail.StockItems.GetAsync(item.Id, true, true)).Units.OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).ToList();

        // Attach SaleFixedAmount commission agreement on unit[0] to prove waived completion produces 0 commission
        using (var scope = env.Factory.Services.CreateScope())
        {
            var comm = scope.ServiceProvider.GetRequiredService<CommissionService>();
            var ben = await comm.CreateBeneficiaryAsync(new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "P2 Broker", "01033334455"));
            await comm.CreateAgreementAsync(new ItemCommissionAgreementRequest(
                ben.Id, null, null, units[0].Id, CommissionBasis.SaleFixedAmount, FixedAmount: 100m), env.OwnerId);
        }

        var guest = env.NewAnonymousClient();
        // 1. Waived completed order -> 0 treasury, 0 commission, BusinessReport & Dashboard show 0 sales and -1200 real cost loss
        const string leadSource = "Marketplace";
        using var c1 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Gift Recipient", phone = "01033334466", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "C", area = "Maadi", street = "Road 9" },
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            leadSource,
            usage = AssemblyUsage.Gaming,
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, c1.StatusCode);
        var o1Id = (await c1.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o1 = await env.ReloadAsync(o1Id);
        Assert.Equal(2000m, o1.Subtotal);
        Assert.Equal(100m, o1.DeliveryFee);
        Assert.Equal(2100m, o1.Total);
        var cashBefore = await env.AccountBalanceAsync(env.CashAccountId);

        using (var w = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{o1Id}/payment/waive",
            new { reason = "Complimentary warranty goodwill replacement", rowVersion = o1.RowVersion },
            await env.StepUpAsync(env.Owner, "p06a-p2-owner@example.test")))
        {
            Assert.Equal(HttpStatusCode.OK, w.StatusCode);
            o1 = (await w.Content.ReadFromJsonAsync<OrderView>())!;
        }
        foreach (var st in new[] { OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Shipped, OrderStatus.Delivered })
        {
            using var s = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{o1Id}/status",
                new { status = st, rowVersion = o1.RowVersion });
            Assert.Equal(HttpStatusCode.OK, s.StatusCode);
            o1 = (await s.Content.ReadFromJsonAsync<OrderView>())!;
        }
        using (var comp = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{o1Id}/complete",
            new { rowVersion = o1.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, comp.StatusCode);

        // Treasury unchanged, commissions = 0
        Assert.Equal(cashBefore, await env.AccountBalanceAsync(env.CashAccountId));
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
            Assert.Equal(0, await db.CommissionLedgerEntries.CountAsync());

        // BusinessReport, Dashboard, ExpenseSummary reflect 0 realized sales and -1200 real cost loss (no fake profit!)
        var today = DateOnly.FromDateTime(env.Clock.GetUtcNow().UtcDateTime);
        var report = await env.Owner.GetFromJsonAsync<BusinessReportView>(
            $"/api/v1/admin/retail/reports/business?from={today:yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        Assert.NotNull(report);
        Assert.Equal(0m, report!.GrossSales);
        Assert.Equal(1200m, report.CostOfGoods);
        Assert.Equal(-1200m, report.NetItemProfit);
        Assert.Equal(-1200m, report.StoreNetResult);
        Assert.Equal(1, report.CompletedOrders);

        var adminDash = await env.Owner.GetFromJsonAsync<AdminDashboardView>(
            $"/api/v1/admin/dashboard?from={today:yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        Assert.NotNull(adminDash);
        var dashboard = adminDash!.Dashboard;
        Assert.Equal(0m, dashboard.Current.GrossSales);
        Assert.Equal(-1200m, dashboard.Current.NetProfit);
        var todayPoint = dashboard.Days.Single(d => d.Date == today);
        Assert.Equal(0m, todayPoint.GrossSales);
        Assert.Equal(-1200m, todayPoint.NetItemProfit);
        Assert.Equal(new DashboardSourceRow(leadSource, report.CompletedOrders, report.GrossSales),
            Assert.Single(dashboard.LeadSources));
        Assert.Equal(new DashboardSourceRow(AssemblyUsage.Gaming, report.CompletedOrders, report.GrossSales),
            Assert.Single(dashboard.Usages));
        var category = Assert.Single(dashboard.TopCategories);
        Assert.Equal(report.GrossSales, category.Sales);
        Assert.Equal(report.CostOfGoods, category.Cost);
        Assert.Equal(report.NetItemProfit, category.Margin);
        Assert.Equal(new DashboardConditionRow(StockCondition.New, report.GrossSales, report.CostOfGoods, report.NetItemProfit, 0m),
            Assert.Single(dashboard.NewVsUsed));
        Assert.Equal(new DashboardBuildSales(0, 0m, 0, 0m, 1, report.GrossSales), dashboard.BuildSales);

        var expSummary = await env.Owner.GetFromJsonAsync<ExpenseSummaryView>(
            $"/api/v1/admin/retail/expenses/summary?from={today:yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        Assert.NotNull(expSummary);
        Assert.Equal(0m, expSummary!.GrossSales);

        // 2. Concurrency: FinanceStaff AddPayment vs Owner WaivePayment on 0-paid order -> linearizable, zero 500
        using var c2 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Race Waive Buyer", phone = "01033334477", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var o2Id = (await c2.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o2 = await env.ReloadAsync(o2Id);
        var ownerStepUp = await env.StepUpAsync(env.Owner, "p06a-p2-owner@example.test");

        var payTask = TestSignIn.PostJsonAsync(env.FinanceStaff, $"/api/v1/admin/retail/orders/{o2Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 500m, moneyAccountId = env.CashAccountId, rowVersion = o2.RowVersion });
        var waiveTask = TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{o2Id}/payment/waive",
            new { reason = "Concurrent owner waiver test", rowVersion = o2.RowVersion }, ownerStepUp);
        var results = await Task.WhenAll(payTask, waiveTask);
        using var rPay = results[0];
        using var rWaive = results[1];

        Assert.NotEqual(HttpStatusCode.InternalServerError, rPay.StatusCode);
        Assert.NotEqual(HttpStatusCode.InternalServerError, rWaive.StatusCode);
        var codes = new[] { rPay.StatusCode, rWaive.StatusCode };
        Assert.Contains(HttpStatusCode.OK, codes);
        Assert.Contains(HttpStatusCode.Conflict, codes);

        var finalO2 = await env.ReloadAsync(o2Id);
        if (rPay.StatusCode == HttpStatusCode.OK)
        {
            Assert.Equal(500m, finalO2.PaidAmount);
            Assert.Equal(1500m, finalO2.Remaining);
            Assert.Equal(PaymentStatus.Unpaid, finalO2.PaymentStatus);
        }
        else
        {
            Assert.Equal(0m, finalO2.PaidAmount);
            Assert.Equal(0m, finalO2.Remaining);
            Assert.Equal(PaymentStatus.Waived, finalO2.PaymentStatus);
            Assert.Equal(cashBefore, await env.AccountBalanceAsync(env.CashAccountId));
        }
    }
}
