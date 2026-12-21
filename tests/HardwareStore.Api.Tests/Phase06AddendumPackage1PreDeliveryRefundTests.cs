using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 06 Addendum Package 1 (P06-DEC-02 ب):
/// Full remaining net-collected pre-delivery refund (including collected shipping, zero forfeiture, server-computed),
/// Finance.Disburse + Finance.ViewVaults + Step-Up + explicit moneyAccountId + audit + idempotency, cancel/status/post-delivery guards,
/// concurrency, shipped-order physical-return PendingInspection guard, and M85 <-> M86 migration verification.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase06AddendumPackage1PreDeliveryRefundTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string DisburseOnlyEmail = "p06a-p1-disburse-only@example.test";

    private sealed class Env(OwnerBootstrapDatabase database, IdentityLoginApiFactory factory, MutableTimeProvider clock) : IAsyncDisposable
    {
        private readonly List<HttpClient> _clients = [];
        public OwnerBootstrapDatabase Database { get; } = database;
        public IdentityLoginApiFactory Factory { get; } = factory;
        public MutableTimeProvider Clock { get; } = clock;
        public RetailTestServices Retail { get; } = database.CreateRetailServices(clock);
        public Guid DisburserId { get; private set; }
        public Guid NonDisburserId { get; private set; }
        public HttpClient Disburser1 { get; private set; } = null!;
        public HttpClient Disburser2 { get; private set; } = null!;
        public HttpClient NonDisburser { get; private set; } = null!;
        public Guid CashAccountId { get; private set; }
        public Guid InstaPayAccountId { get; private set; }
        public Guid InactiveCashAccountId { get; private set; }

        public static async Task<Env> StartAsync(OwnerBootstrapPostgreSqlFixture fixture)
        {
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 20, 8, 0, 0, TimeSpan.Zero));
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
            DisburserId = await AdminApiFactory.StaffAsync(Database, "p06a-p1-disburser1@example.test",
                "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.CompleteOrder",
                "Sales.ProcessReturn", "Sales.ViewCustomerContact", "Finance.VerifyPayment", "Finance.ViewVaults",
                "Finance.ViewReports", "Finance.Disburse", "Finance.ManageExpenses", "Finance.ManagePartnerAgreements",
                "Inventory.View", "Inventory.ViewCosts", "Catalog.ManageProducts");
            await AdminApiFactory.StaffAsync(Database, "p06a-p1-disburser2@example.test",
                "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.CompleteOrder", "Finance.VerifyPayment", "Finance.Disburse", "Finance.ViewVaults");
            NonDisburserId = await AdminApiFactory.StaffAsync(Database, "p06a-p1-nodisburse@example.test",
                "Sales.ViewOrders", "Sales.ApproveOrder", "Finance.VerifyPayment", "Finance.ViewVaults");

            // Provision all roles before sign-in. Later role changes invalidate existing staff sessions.
            await AdminApiFactory.StaffAsync(Database, DisburseOnlyEmail, "Finance.Disburse");
            Disburser1 = await AdminApiFactory.SignedInAsync(Factory, "p06a-p1-disburser1@example.test");
            Disburser2 = await AdminApiFactory.SignedInAsync(Factory, "p06a-p1-disburser2@example.test");
            NonDisburser = await AdminApiFactory.SignedInAsync(Factory, "p06a-p1-nodisburse@example.test");
            _clients.AddRange([Disburser1, Disburser2, NonDisburser]);

            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط", "Terms", "نص", "Body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, DisburserId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Shipping with
            {
                DefaultFee = 100m,
                FreeShippingEnabled = false
            }, current.RowVersion, DisburserId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Payment with
            {
                ShippingPaidUpfront = true,
                DepositRequired = true,
                DepositThreshold = 1000m,
                DepositPercent = 10m,
                InstaPayEnabled = true,
                InstaPayAddress = "store@instapay"
            }, current.RowVersion, DisburserId);

            await using var db = await Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
            var defaultCash = await db.MoneyAccounts.FirstAsync(a => a.Kind == MoneyAccountKind.Cash && a.IsActive);
            CashAccountId = defaultCash.Id;

            var existingInsta = await db.MoneyAccounts.AsNoTracking().FirstOrDefaultAsync(a => a.Kind == MoneyAccountKind.InstaPay && a.IsActive);
            if (existingInsta is not null)
            {
                InstaPayAccountId = existingInsta.Id;
            }
            else
            {
                var instAcc = new MoneyAccount
                {
                    Id = Guid.CreateVersion7(),
                    Name = "InstaPay Main",
                    Kind = MoneyAccountKind.InstaPay,
                    OpeningBalance = 0m,
                    IsActive = true,
                    SortOrder = 2,
                    CreatedAtUtc = Clock.GetUtcNow().ToUniversalTime()
                };
                db.MoneyAccounts.Add(instAcc);
                await db.SaveChangesAsync();
                InstaPayAccountId = instAcc.Id;
            }

            var inactiveCash = new MoneyAccount
            {
                Id = Guid.CreateVersion7(),
                Name = "Inactive Drawer",
                Kind = MoneyAccountKind.Cash,
                OpeningBalance = 5000m,
                IsActive = false,
                SortOrder = 9,
                CreatedAtUtc = Clock.GetUtcNow().ToUniversalTime()
            };
            db.MoneyAccounts.Add(inactiveCash);
            await db.SaveChangesAsync();
            InactiveCashAccountId = inactiveCash.Id;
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

        public async Task SetOpeningBalanceAsync(Guid accountId, decimal openingBalance)
        {
            await using var db = await Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
            var acc = await db.MoneyAccounts.SingleAsync(a => a.Id == accountId);
            acc.OpeningBalance = openingBalance;
            acc.RowVersion++;
            await db.SaveChangesAsync();
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    [Fact]
    public async Task Migration_M85_to_M86_has_no_pending_model_changes_preserves_legacy_orders_and_supports_down_up()
    {
        await using var env = await Env.StartAsync(fixture);
        await using var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
        Assert.False(db.Database.HasPendingModelChanges());

        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync("20261219223001_M85_OrderPaymentIdempotency");

        // Seed a legacy pre-M86 paid order directly in PostgreSQL
        var legacyOrderId = Guid.CreateVersion7();
        var legacyPayId = Guid.CreateVersion7();
        var now = env.Clock.GetUtcNow().ToUniversalTime();
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO store_orders (
                id, reference, tracking_token, channel, customer_name, phone_number, phone_has_whatsapp,
                fulfillment_method, status, payment_status, payment_method, payment_required,
                subtotal, coupon_discount, delivery_fee, total, upfront_amount, deposit_amount,
                paid_amount, refunded_amount, is_blacklisted, reservation_auto_release,
                created_at_utc, updated_at_utc, row_version
            ) VALUES (
                {legacyOrderId}, 'MA-LEG-M85', 'legacytokm850000000001', 'Online', 'Legacy Buyer', '01001119988', true,
                'Pickup', 'Confirmed', 'Unpaid', 'CashOnDelivery', true,
                2000, 0, 0, 2000, 0, 0,
                500, 0, false, false,
                {now}, {now}, 1
            )
            """);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO order_payments (id, order_id, method, amount, money_account_id, actor_user_account_id, created_at_utc)
            VALUES ({legacyPayId}, {legacyOrderId}, 'Cash', 500, {env.CashAccountId}, {env.DisburserId}, {now})
            """);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO money_movements (id, account_id, amount, source, source_id, reference, occurred_on, actor_user_account_id, created_at_utc)
            VALUES ({Guid.CreateVersion7()}, {env.CashAccountId}, 500, 'Sale', {legacyPayId}, 'MA-LEG-M85', {DateOnly.FromDateTime(now.UtcDateTime)}, {env.DisburserId}, {now})
            """);

        // Migrate Up M85 -> M86
        await migrator.MigrateAsync("20261220060001_M86_OrderPreDeliveryRefunds");
        Assert.Equal(500m, await db.Database.SqlQuery<decimal>($"""
            SELECT paid_amount AS "Value" FROM store_orders WHERE id = {legacyOrderId}
            """).SingleAsync());
        Assert.Equal(0L, await db.Database.SqlQuery<long>($"""
            SELECT count(*) AS "Value" FROM order_pre_delivery_refunds WHERE order_id = {legacyOrderId}
            """).SingleAsync());

        // Exercise the current API only after applying the migrations required by its EF model.
        await migrator.MigrateAsync();
        Assert.False(db.Database.HasPendingModelChanges());
        var loaded = await env.ReloadAsync(legacyOrderId);
        Assert.Equal(500m, loaded.PaidAmount);
        Assert.Empty(loaded.PreDeliveryRefunds!);

        var stepUp = await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test");
        using var refundResp = await TestSignIn.PostJsonAsync(env.Disburser1,
            $"/api/v1/admin/retail/orders/{legacyOrderId}/pre-delivery-refund",
            new { moneyAccountId = env.CashAccountId, reason = "Legacy customer cancelled before pickup", rowVersion = loaded.RowVersion },
            stepUp);
        Assert.Equal(HttpStatusCode.OK, refundResp.StatusCode);
        var refundedView = await refundResp.Content.ReadFromJsonAsync<OrderView>();
        Assert.NotNull(refundedView);
        Assert.Equal(500m, refundedView!.RefundedAmount);
        Assert.Equal(PaymentStatus.Refunded, refundedView.PaymentStatus);

        // Migrate Down M86 -> M85 and back Up M85 -> M86 cleanly
        await migrator.MigrateAsync("20261220060001_M86_OrderPreDeliveryRefunds");
        await migrator.MigrateAsync("20261219223001_M85_OrderPaymentIdempotency");
        await migrator.MigrateAsync("20261220060001_M86_OrderPreDeliveryRefunds");
        await migrator.MigrateAsync();
        Assert.False(db.Database.HasPendingModelChanges());
    }

    [Fact]
    public async Task Owner_example_full_net_refund_includes_shipping_enforces_auth_stepup_vault_idempotency_audit_and_zero_auto_expense()
    {
        await using var env = await Env.StartAsync(fixture);
        var partner = await env.Retail.CreateAsync("P06A Partner", 20m);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A RTX 4080", "New", 2, 12000m, 15000m, PartnerId: partner.Id));
        await env.Retail.PublishAsync(item);

        var unitId = (await env.Retail.StockItems.GetAsync(item.Id, true, true)).Units
            .OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).First().Id;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var comm = scope.ServiceProvider.GetRequiredService<CommissionService>();
            var ben = await comm.CreateBeneficiaryAsync(new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "P06A Broker", "01007776655"));
            await comm.CreateAgreementAsync(new ItemCommissionAgreementRequest(
                ben.Id, null, null, unitId, CommissionBasis.SaleFixedAmount, FixedAmount: 150m), env.DisburserId);
        }

        // Exact owner example: 15,000 item + 100 shipping = 15,100 total; Upfront = 1,500 deposit + 100 shipping = 1,600
        var guest = env.NewAnonymousClient();
        using var createResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Owner Example Buyer", phone = "01002223344", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "C", area = "Nasr City", street = "Makram Ebeid" },
            paymentMethod = OrderPaymentMethod.InstaPay,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, createResp.StatusCode);
        var placed = await createResp.Content.ReadFromJsonAsync<CustomerOrderView>();
        Assert.NotNull(placed);
        Assert.Equal(15100m, placed!.Total);
        Assert.Equal(100m, placed.DeliveryFee);
        Assert.Equal(1600m, placed.UpfrontAmount);

        var order = await env.ReloadAsync(placed.Id);
        Assert.Equal(1500m, order.DepositAmount);

        // Confirm & collect 1600 via InstaPay
        using var confirmResp = await TestSignIn.PostJsonAsync(env.Disburser1,
            $"/api/v1/admin/retail/orders/{order.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = order.RowVersion });
        Assert.Equal(HttpStatusCode.OK, confirmResp.StatusCode);
        order = (await confirmResp.Content.ReadFromJsonAsync<OrderView>())!;

        using var payResp = await TestSignIn.PostJsonAsync(env.Disburser1,
            $"/api/v1/admin/retail/orders/{order.Id}/payments",
            new { method = OrderPaymentMethod.InstaPay, amount = 1600m, moneyAccountId = env.InstaPayAccountId, rowVersion = order.RowVersion });
        Assert.Equal(HttpStatusCode.OK, payResp.StatusCode);
        order = (await payResp.Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(1600m, order.PaidAmount);
        Assert.Equal(1600m, await env.AccountBalanceAsync(env.InstaPayAccountId));

        // Cancel MUST be blocked while netPaid == 1600
        using var blockedCancel = await TestSignIn.PostJsonAsync(env.Disburser1,
            $"/api/v1/admin/retail/orders/{order.Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = order.RowVersion });
        Assert.Equal(HttpStatusCode.Conflict, blockedCancel.StatusCode);

        // Each finance permission alone is insufficient, even with Step-Up and a known account ID.
        using var disburseOnly = await AdminApiFactory.SignedInAsync(env.Factory, DisburseOnlyEmail);
        var refundRoute = $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund";
        var refundRequest = new { moneyAccountId = env.InstaPayAccountId, reason = "Customer changed mind before delivery", rowVersion = order.RowVersion };
        var disburseOnlyStepUp = await env.StepUpAsync(disburseOnly, DisburseOnlyEmail);
        using var noVaultPermission = await TestSignIn.PostJsonAsync(disburseOnly, refundRoute, refundRequest, disburseOnlyStepUp);
        Assert.Equal(HttpStatusCode.Forbidden, noVaultPermission.StatusCode);

        var nonDisbStepUp = await env.StepUpAsync(env.NonDisburser, "p06a-p1-nodisburse@example.test");
        using var noPermResp = await TestSignIn.PostJsonAsync(env.NonDisburser, refundRoute, refundRequest, nonDisbStepUp);
        Assert.Equal(HttpStatusCode.Forbidden, noPermResp.StatusCode);
        Assert.Equal(1600m, await env.AccountBalanceAsync(env.InstaPayAccountId));
        var afterDenied = await env.ReloadAsync(order.Id);
        Assert.Equal(order.RowVersion, afterDenied.RowVersion);
        Assert.Equal(order.RefundedAmount, afterDenied.RefundedAmount);
        Assert.Empty(afterDenied.PreDeliveryRefunds!);

        // Step-Up guard: both permissions without X-Step-Up-Code still get 403.
        using var noStepUpResp = await TestSignIn.PostJsonAsync(env.Disburser1,
            $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund",
            new { moneyAccountId = env.InstaPayAccountId, reason = "Customer changed mind before delivery", rowVersion = order.RowVersion });
        Assert.Equal(HttpStatusCode.Forbidden, noStepUpResp.StatusCode);

        // Insufficient balance in Cash vault (500 < 1600): MUST fail 409 INSUFFICIENT_ACCOUNT_BALANCE, rollback cleanly, NOT burn IdempotencyKey
        await env.SetOpeningBalanceAsync(env.CashAccountId, 500m);
        using (var lowResp = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund",
            new { moneyAccountId = env.CashAccountId, reason = "Customer cancelled before delivery", rowVersion = order.RowVersion, idempotencyKey = "p1-owner-ex" },
            await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test")))
        {
            Assert.Equal(HttpStatusCode.Conflict, lowResp.StatusCode);
            using var lowDoc = JsonDocument.Parse(await lowResp.Content.ReadAsStringAsync());
            Assert.Equal("INSUFFICIENT_ACCOUNT_BALANCE", lowDoc.RootElement.GetProperty("code").GetString());
        }
        Assert.Equal(500m, await env.AccountBalanceAsync(env.CashAccountId));
        var afterFailed = await env.ReloadAsync(order.Id);
        Assert.Equal(0m, afterFailed.RefundedAmount);
        Assert.Equal(PaymentStatus.Unpaid, afterFailed.PaymentStatus);
        Assert.Empty(afterFailed.PreDeliveryRefunds!);

        // Fund Cash vault to 2000 (different from original InstaPay vault!) and send extra client "amount": 500 which MUST be ignored
        await env.SetOpeningBalanceAsync(env.CashAccountId, 2000m);
        var versionBeforeRefund = afterFailed.RowVersion;
        using var okRefundResp = await TestSignIn.PostJsonAsync(env.Disburser1,
            $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund",
            new
            {
                moneyAccountId = env.CashAccountId,
                amount = 500m, // client-supplied field MUST be ignored by server
                reason = "Customer cancelled before delivery",
                rowVersion = versionBeforeRefund,
                idempotencyKey = "p1-owner-ex"
            },
            await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test"));
        Assert.Equal(HttpStatusCode.OK, okRefundResp.StatusCode);
        var refunded = (await okRefundResp.Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(1600m, refunded.PaidAmount);
        Assert.Equal(1600m, refunded.RefundedAmount);
        Assert.Equal(PaymentStatus.Refunded, refunded.PaymentStatus);
        Assert.Equal(0m, refunded.Remaining);
        Assert.Equal(0m, refunded.UpfrontDue);
        Assert.Single(refunded.PreDeliveryRefunds!);
        Assert.Equal(1600m, refunded.PreDeliveryRefunds![0].Amount);
        Assert.Equal(env.CashAccountId, refunded.PreDeliveryRefunds[0].MoneyAccountId);
        Assert.Equal("Customer cancelled before delivery", refunded.PreDeliveryRefunds[0].Reason);
        Assert.Equal(env.DisburserId, refunded.PreDeliveryRefunds[0].ActorUserAccountId);

        // Treasury check: Cash decreased by 1600 (2000 -> 400), InstaPay stayed 1600, movement has Source = PreDeliveryRefund
        Assert.Equal(400m, await env.AccountBalanceAsync(env.CashAccountId));
        Assert.Equal(1600m, await env.AccountBalanceAsync(env.InstaPayAccountId));
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            var movement = await db.MoneyMovements.AsNoTracking()
                .SingleAsync(m => m.Source == MoneySource.PreDeliveryRefund && m.SourceId == refunded.PreDeliveryRefunds[0].Id);
            Assert.Equal(-1600m, movement.Amount);
            Assert.Equal(env.CashAccountId, movement.AccountId);
            Assert.Equal(refunded.Reference, movement.Reference);
            Assert.Equal(0, await db.Expenses.CountAsync());
            Assert.Equal(0, await db.PartnerEarnings.CountAsync());
            Assert.Equal(0, await db.CommissionLedgerEntries.CountAsync());
            Assert.Equal(CommissionAgreementStatus.Active, (await db.ItemCommissionAgreements.SingleAsync(a => a.UnitId == unitId)).Status);
        }

        // Audit trail check (AuditSaveChangesInterceptor records table names in audit_entries)
        await using (var auditDb = await env.Factory.Services.GetRequiredService<IDbContextFactory<SecurityAuditDbContext>>().CreateDbContextAsync())
        {
            var hasRefundAudit = await auditDb.AuditEntries.AsNoTracking()
                .AnyAsync(a => a.Entity == "order_pre_delivery_refunds" && a.EntityId == refunded.PreDeliveryRefunds[0].Id.ToString());
            var orderAudits = await auditDb.AuditEntries.AsNoTracking()
                .Where(a => a.Entity == "store_orders" && a.EntityId == order.Id.ToString())
                .Select(a => a.Changes)
                .ToListAsync();
            Assert.True(hasRefundAudit);
            Assert.Contains(orderAudits, c => c.Contains("RefundedAmount", StringComparison.Ordinal));
        }

        // Refunded order CANNOT move forward to Preparing and CANNOT take new payments
        using (var fwdResp = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{order.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = refunded.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, fwdResp.StatusCode);

        using (var extraPayResp = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{order.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 100m, rowVersion = refunded.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, extraPayResp.StatusCode);

        // Now cancel succeeds and releases confirmed (unshipped) stock
        using var cancelResp = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{order.Id}/status",
            new { status = OrderStatus.Cancelled, notes = "Cancelled after full refund", rowVersion = refunded.RowVersion });
        Assert.Equal(HttpStatusCode.OK, cancelResp.StatusCode);
        var cancelled = (await cancelResp.Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(OrderStatus.Cancelled, cancelled.Status);
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            Assert.Equal(UnitStatus.Available, (await db.Units.AsNoTracking().SingleAsync(u => u.Id == unitId)).Status);
        }

        // Lost-response retry AFTER cancellation with same IdempotencyKey & old RowVersion -> 200 OK, zero duplicate movement
        using var replayResp = await TestSignIn.PostJsonAsync(env.Disburser1,
            $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund",
            new { moneyAccountId = env.CashAccountId, reason = "Customer cancelled before delivery", rowVersion = versionBeforeRefund, idempotencyKey = "p1-owner-ex" },
            await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test"));
        Assert.Equal(HttpStatusCode.OK, replayResp.StatusCode);
        Assert.Equal(400m, await env.AccountBalanceAsync(env.CashAccountId));

        // Conflicting payload with same IdempotencyKey -> 409 IDEMPOTENCY_KEY_CONFLICT
        using var conflictResp = await TestSignIn.PostJsonAsync(env.Disburser1,
            $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund",
            new { moneyAccountId = env.InstaPayAccountId, reason = "Customer cancelled before delivery", rowVersion = versionBeforeRefund, idempotencyKey = "p1-owner-ex" },
            await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test"));
        Assert.Equal(HttpStatusCode.Conflict, conflictResp.StatusCode);
        using (var cDoc = JsonDocument.Parse(await conflictResp.Content.ReadAsStringAsync()))
            Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", cDoc.RootElement.GetProperty("code").GetString());

        // Business report before any separate courier expense = all zeros
        var today = DateOnly.FromDateTime(env.Clock.GetUtcNow().UtcDateTime);
        var report0 = await env.Disburser1.GetFromJsonAsync<BusinessReportView>(
            $"/api/v1/admin/retail/reports/business?from={today:yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        Assert.NotNull(report0);
        Assert.Equal(0m, report0!.GrossSales);
        Assert.Equal(0m, report0.Refunds);
        Assert.Equal(0m, report0.CostOfGoods);
        Assert.Equal(0m, report0.AdditionalDirectExpenses);
        Assert.Equal(0m, report0.GeneralOverhead);
        Assert.Equal(0m, report0.StoreNetResult);

        // Actual courier shipping loss is recorded manually as a separate expense (never auto-created, never duplicated)
        using var expTypeResp = await TestSignIn.PostJsonAsync(env.Disburser1, "/api/v1/admin/retail/expense-types",
            new { name = "Courier Shipping Loss", defaultClassification = ExpenseClassification.GeneralOverhead, isActive = true });
        Assert.Equal(HttpStatusCode.Created, expTypeResp.StatusCode);
        using var expResp = await TestSignIn.PostJsonAsync(env.Disburser1, "/api/v1/admin/retail/expenses",
            new
            {
                expenseDate = today,
                amount = 100m,
                category = "Courier Shipping Loss",
                classification = ExpenseClassification.GeneralOverhead,
                note = "Actual courier charge on cancelled shipment",
                moneyAccountId = env.CashAccountId
            });
        Assert.Equal(HttpStatusCode.OK, expResp.StatusCode);
        Assert.Equal(300m, await env.AccountBalanceAsync(env.CashAccountId));
        var report1 = await env.Disburser1.GetFromJsonAsync<BusinessReportView>(
            $"/api/v1/admin/retail/reports/business?from={today:yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        Assert.Equal(100m, report1!.GeneralOverhead);
        Assert.Equal(-100m, report1.StoreNetResult);
    }

    [Fact]
    public async Task Validation_guards_reject_empty_missing_inactive_vault_short_reason_and_mismatched_idempotency_key()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A Guard GPU", "New", 1, 1000m, 2000m));
        await env.Retail.PublishAsync(item);

        var guest = env.NewAnonymousClient();
        using var c = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Guard Buyer", phone = "01001239988", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.InstaPay,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, c.StatusCode);
        var oId = (await c.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var order = await env.ReloadAsync(oId);
        using (var p = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{oId}/payments",
            new { method = OrderPaymentMethod.InstaPay, amount = 1000m, moneyAccountId = env.InstaPayAccountId, rowVersion = order.RowVersion }))
            order = (await p.Content.ReadFromJsonAsync<OrderView>())!;

        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund",
            new { moneyAccountId = Guid.Empty, reason = "Valid reason here", rowVersion = order.RowVersion },
            await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test")))
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);

        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund",
            new { moneyAccountId = env.InstaPayAccountId, reason = "abc", rowVersion = order.RowVersion },
            await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test")))
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);

        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund",
            new { moneyAccountId = Guid.NewGuid(), reason = "Valid reason here", rowVersion = order.RowVersion },
            await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test")))
            Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);

        using (var r = await TestSignIn.PostJsonAsync(env.Disburser2, $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund",
            new { moneyAccountId = env.InactiveCashAccountId, reason = "Valid reason here", rowVersion = order.RowVersion },
            await env.StepUpAsync(env.Disburser2, "p06a-p1-disburser2@example.test")))
            Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);

        var mismatchedHeaders = new Dictionary<string, string>(await env.StepUpAsync(env.Disburser2, "p06a-p1-disburser2@example.test"))
        {
            ["Idempotency-Key"] = "hdr-key-1"
        };
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser2, $"/api/v1/admin/retail/orders/{order.Id}/pre-delivery-refund",
            new { moneyAccountId = env.InstaPayAccountId, reason = "Valid reason here", rowVersion = order.RowVersion, idempotencyKey = "body-key-2" },
            mismatchedHeaders))
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task Partial_prior_refund_only_refunds_remaining_net_and_post_delivery_uses_returns_workflow()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A SSD", "New", 2, 1000m, 2000m));
        await env.Retail.PublishAsync(item);

        // Order 1: Paid 1600 with prior RefundedAmount 400 -> pre-delivery refund disburses ONLY 1200
        var guest = env.NewAnonymousClient();
        using var c1 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Partial Prior", phone = "01003334455", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.InstaPay,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var o1Id = (await c1.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o1 = await env.ReloadAsync(o1Id);
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o1Id}/payments",
            new { method = OrderPaymentMethod.InstaPay, amount = 1600m, moneyAccountId = env.InstaPayAccountId, rowVersion = o1.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);

        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            var row = await db.Orders.SingleAsync(o => o.Id == o1Id);
            row.RefundedAmount = 400m;
            await db.SaveChangesAsync();
        }
        o1 = await env.ReloadAsync(o1Id);
        var stepUp = await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test");
        using var refResp = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o1Id}/pre-delivery-refund",
            new { moneyAccountId = env.InstaPayAccountId, reason = "Refund remaining net paid balance", rowVersion = o1.RowVersion },
            stepUp);
        Assert.Equal(HttpStatusCode.OK, refResp.StatusCode);
        var o1Ref = (await refResp.Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(1600m, o1Ref.RefundedAmount);
        Assert.Equal(1200m, o1Ref.PreDeliveryRefunds!.Single().Amount);
        Assert.Equal(400m, await env.AccountBalanceAsync(env.InstaPayAccountId));

        // Order 2: Delivered -> pre-delivery refund rejected with POST_DELIVERY_USE_RETURNS, post-delivery return works intact
        using var c2 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Delivered Buyer", phone = "01003334466", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.InstaPay,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var o2Id = (await c2.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o2 = await env.ReloadAsync(o2Id);
        foreach (var st in new[] { OrderStatus.Confirmed, OrderStatus.Preparing })
        {
            using var stResp = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o2Id}/status",
                new { status = st, rowVersion = o2.RowVersion });
            Assert.Equal(HttpStatusCode.OK, stResp.StatusCode);
            o2 = (await stResp.Content.ReadFromJsonAsync<OrderView>())!;
        }
        using (var p2 = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o2Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 2000m, moneyAccountId = env.CashAccountId, rowVersion = o2.RowVersion }))
            o2 = (await p2.Content.ReadFromJsonAsync<OrderView>())!;
        using (var delResp = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o2Id}/status",
            new { status = OrderStatus.Delivered, rowVersion = o2.RowVersion }))
            o2 = (await delResp.Content.ReadFromJsonAsync<OrderView>())!;

        using var postDelRef = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o2Id}/pre-delivery-refund",
            new { moneyAccountId = env.CashAccountId, reason = "Try pre-delivery refund after delivery", rowVersion = o2.RowVersion },
            await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test"));
        Assert.Equal(HttpStatusCode.Conflict, postDelRef.StatusCode);
        using (var doc = JsonDocument.Parse(await postDelRef.Content.ReadAsStringAsync()))
            Assert.Equal("POST_DELIVERY_USE_RETURNS", doc.RootElement.GetProperty("code").GetString());

        // Existing post-delivery return workflow still succeeds cleanly
        var o2Item = o2.Items.Single();
        var o2UnitId = o2Item.Components.Single().UnitId;
        using var openNotReceived = await TestSignIn.PostJsonAsync(env.Disburser1, "/api/v1/admin/retail/returns",
            new { orderId = o2Id, orderItemId = o2Item.Id, unitId = o2UnitId, refundAmount = 0m, reason = "Reported delivery discrepancy", category = ReturnCategory.NotReceived });
        Assert.Equal(HttpStatusCode.OK, openNotReceived.StatusCode);
        var ordinaryReturn = (await openNotReceived.Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.True(ordinaryReturn.CanReject);

        var listedReturns = await env.Disburser1.GetFromJsonAsync<ReturnView[]>("/api/v1/admin/retail/returns?category=NotReceived");
        Assert.True(Assert.Single(listedReturns!, entry => entry.Id == ordinaryReturn.Id).CanReject);
        using var rejected = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/returns/{ordinaryReturn.Id}/reject",
            new { notes = "Delivery confirmed", rowVersion = ordinaryReturn.RowVersion });
        Assert.Equal(HttpStatusCode.OK, rejected.StatusCode);
        Assert.False((await rejected.Content.ReadFromJsonAsync<ReturnView>())!.CanReject);

        using var openRet = await TestSignIn.PostJsonAsync(env.Disburser1, "/api/v1/admin/retail/returns",
            new { orderId = o2Id, orderItemId = o2Item.Id, unitId = o2UnitId, refundAmount = 2000m, reason = "Post-delivery return", category = ReturnCategory.Warranty });
        Assert.Equal(HttpStatusCode.OK, openRet.StatusCode);
        var retView = (await openRet.Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.True(retView.CanReject);
        using var inspRet = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/returns/{retView.Id}/inspect",
            new { condition = "New", notes = "Sealed", rowVersion = retView.RowVersion, refundAccountId = env.CashAccountId },
            await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test"));
        Assert.Equal(HttpStatusCode.OK, inspRet.StatusCode);
        Assert.False((await inspRet.Content.ReadFromJsonAsync<ReturnView>())!.CanReject);
    }

    [Fact]
    public async Task Shipped_cancel_holds_units_in_pending_inspection_never_restocks_on_expiry_and_preserves_report_and_commission()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A Shipped GPU", "New", 1, 8000m, 10000m));
        await env.Retail.PublishAsync(item);
        var unitId = (await env.Retail.StockItems.GetAsync(item.Id, true, true)).Units.Single().Id;

        Guid beneficiaryId;
        Guid agreementId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var comm = scope.ServiceProvider.GetRequiredService<CommissionService>();
            var ben = await comm.CreateBeneficiaryAsync(new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "Ship Broker", "01005556677"));
            beneficiaryId = ben.Id;
            var ag = await comm.CreateAgreementAsync(new ItemCommissionAgreementRequest(
                ben.Id, null, null, unitId, CommissionBasis.SaleFixedAmount, FixedAmount: 250m), env.DisburserId);
            agreementId = ag.Id;
        }

        // Also build a 1-copy Reserved assembly to verify shipped-cancel does NOT re-publish the assembly before inspection
        var asmPart = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A Asm CPU", "New", 1, 3000m, 4000m));
        var asmUnitId = (await env.Retail.StockItems.GetAsync(asmPart.Id, true, true)).Units.Single().Id;
        var createdAsm = await env.Retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Shipped Build", [asmUnitId]));
        var updatedAsm = await env.Retail.Assemblies.UpdateAssemblyAsync(createdAsm.Id, new AssemblyUpdateRequest(
            "Shipped Build", "تجميعة شحن", "Shipped Build", 4200m, createdAsm.RowVersion, Usage: AssemblyUsage.Gaming));
        var publishedAsm = await env.Retail.Assemblies.SetAssemblyPublishedAsync(updatedAsm.Id, true, updatedAsm.RowVersion);

        // Place delivery order for the single GPU with customer email
        var guest = env.NewAnonymousClient();
        using var c1 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Shipped Buyer", phone = "01004445566", phoneHasWhatsApp = true, email = "shipped@example.test" },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "C", area = "Maadi", street = "Road 9" },
            paymentMethod = OrderPaymentMethod.InstaPay,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var oId = (await c1.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o = await env.ReloadAsync(oId);
        // Upfront = 1000 deposit + 100 shipping = 1100
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{oId}/status",
            new { status = OrderStatus.Confirmed, rowVersion = o.RowVersion }))
            o = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{oId}/payments",
            new { method = OrderPaymentMethod.InstaPay, amount = 1100m, moneyAccountId = env.InstaPayAccountId, rowVersion = o.RowVersion }))
            o = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{oId}/status",
            new { status = OrderStatus.Preparing, rowVersion = o.RowVersion }))
            o = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{oId}/status",
            new { status = OrderStatus.Shipped, rowVersion = o.RowVersion }))
            o = (await r.Content.ReadFromJsonAsync<OrderView>())!;

        // Even if a shipped order somehow had an expired ReservedUntilUtc, ExpireDueReservationsAsync MUST NEVER release it!
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            var row = await db.Orders.SingleAsync(x => x.Id == oId);
            row.ReservedUntilUtc = env.Clock.GetUtcNow().AddHours(-2);
            row.ReservationAutoRelease = true;
            await db.SaveChangesAsync();
        }
        using (var scope = env.Factory.Services.CreateScope())
        {
            var fulfillment = scope.ServiceProvider.GetRequiredService<OrderFulfillmentService>();
            var (handled, _) = await fulfillment.ExpireDueReservationsAsync();
            Assert.Equal(0, handled);
        }
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            Assert.Equal(UnitStatus.Sold, (await db.Units.AsNoTracking().SingleAsync(u => u.Id == unitId)).Status);
        }

        // Refund the 1100 before cancelling the shipped order
        var stepUp = await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test");
        o = await env.ReloadAsync(oId);
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{oId}/pre-delivery-refund",
            new { moneyAccountId = env.InstaPayAccountId, reason = "Customer refused shipment with courier", rowVersion = o.RowVersion },
            stepUp))
        {
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            o = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        }

        // Cancel Shipped -> unit MUST enter PendingInspection (NOT Available), with OrderReturn(NotReceived, 0)
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{oId}/status",
            new { status = OrderStatus.Cancelled, notes = "Courier returning parcel", rowVersion = o.RowVersion }))
        {
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            o = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        }
        Assert.Equal(OrderStatus.Cancelled, o.Status);

        Guid pendingReturnId;
        long pendingReturnVersion;
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            Assert.Equal(UnitStatus.PendingInspection, (await db.Units.AsNoTracking().SingleAsync(u => u.Id == unitId)).Status);
            var ret = await db.OrderReturns.AsNoTracking().SingleAsync(x => x.OrderId == oId && x.UnitId == unitId);
            Assert.Equal(ReturnStatus.PendingInspection, ret.Status);
            Assert.Equal(ReturnCategory.NotReceived, ret.Category);
            Assert.Equal(0m, ret.RefundAmount);
            pendingReturnId = ret.Id;
            pendingReturnVersion = ret.RowVersion;
        }

        var listedReturns = await env.Disburser1.GetFromJsonAsync<ReturnView[]>("/api/v1/admin/retail/returns?category=NotReceived");
        var pendingReturn = Assert.Single(listedReturns!, entry => entry.Id == pendingReturnId);
        Assert.Equal(ReturnStatus.PendingInspection, pendingReturn.Status);
        Assert.False(pendingReturn.CanReject);

        // Rejecting the courier return for a cancelled shipment MUST fail (409) so unit cannot flip back to Sold
        using (var rej = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/returns/{pendingReturnId}/reject",
            new { notes = "Invalid reject", rowVersion = pendingReturnVersion }))
            Assert.Equal(HttpStatusCode.Conflict, rej.StatusCode);

        // Count ReturnUpdate emails before inspection -> inspecting cancelled-shipment courier return MUST NOT email customer
        int returnEmailsBefore;
        await using (var idDb = await env.Factory.Services.GetRequiredService<IDbContextFactory<IdentityDbContext>>().CreateDbContextAsync())
        {
            returnEmailsBefore = await idDb.EmailOutbox.CountAsync(m => m.Kind == IdentityEmailOutboxWriter.ReturnUpdateKind);
        }

        using (var insp = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/returns/{pendingReturnId}/inspect",
            new { condition = "New", notes = "Sealed box returned by courier", rowVersion = pendingReturnVersion }))
            Assert.Equal(HttpStatusCode.OK, insp.StatusCode);

        await using (var idDb = await env.Factory.Services.GetRequiredService<IDbContextFactory<IdentityDbContext>>().CreateDbContextAsync())
        {
            var returnEmailsAfter = await idDb.EmailOutbox.CountAsync(m => m.Kind == IdentityEmailOutboxWriter.ReturnUpdateKind);
            Assert.Equal(returnEmailsBefore, returnEmailsAfter);
        }

        // Unit is now Available, BusinessReport has ZERO COGS/refund distortion, and commission agreement stayed Active!
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            Assert.Equal(UnitStatus.Available, (await db.Units.AsNoTracking().SingleAsync(u => u.Id == unitId)).Status);
            Assert.Equal(CommissionAgreementStatus.Active, (await db.ItemCommissionAgreements.AsNoTracking().SingleAsync(a => a.Id == agreementId)).Status);
        }
        var today = DateOnly.FromDateTime(env.Clock.GetUtcNow().UtcDateTime);
        var report = await env.Disburser1.GetFromJsonAsync<BusinessReportView>(
            $"/api/v1/admin/retail/reports/business?from={today:yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        Assert.NotNull(report);
        Assert.Equal(0m, report!.GrossSales);
        Assert.Equal(0m, report.Refunds);
        Assert.Equal(0m, report.CostOfGoods);
        Assert.Equal(0m, report.StoreNetResult);
        Assert.Equal(0, report.Returns);

        // Reselling the returned unit on a real Completed order MUST still accrue the original SaleFixedAmount commission!
        using var cReal = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Real Second Buyer", phone = "01004445599", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.InstaPay,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var realId = (await cReal.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var realOrder = await env.ReloadAsync(realId);
        foreach (var st in new[] { OrderStatus.Confirmed, OrderStatus.Preparing })
        {
            using var stResp = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{realId}/status",
                new { status = st, rowVersion = realOrder.RowVersion });
            realOrder = (await stResp.Content.ReadFromJsonAsync<OrderView>())!;
        }
        using (var payReal = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{realId}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 10000m, moneyAccountId = env.CashAccountId, rowVersion = realOrder.RowVersion }))
            realOrder = (await payReal.Content.ReadFromJsonAsync<OrderView>())!;
        using (var delReal = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{realId}/status",
            new { status = OrderStatus.Delivered, rowVersion = realOrder.RowVersion }))
            realOrder = (await delReal.Content.ReadFromJsonAsync<OrderView>())!;
        using (var compReal = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{realId}/complete",
            new { rowVersion = realOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, compReal.StatusCode);

        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            var accrual = await db.CommissionLedgerEntries.AsNoTracking()
                .SingleAsync(e => e.BeneficiaryId == beneficiaryId && e.AgreementId == agreementId && e.OrderId == realId);
            Assert.Equal(250m, accrual.Amount);
        }

        // Shipped assembly order cancelled -> assembly stays Sold (NOT re-published), part is PendingInspection
        using var cAsm = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Asm Buyer", phone = "01008889900", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "C", area = "Dokki", street = "Tahrir St" },
            paymentMethod = OrderPaymentMethod.InstaPay,
            items = new[] { new { assemblyId = publishedAsm.Id, quantity = 1 } },
            termsAccepted = true
        });
        var asmOrderId = (await cAsm.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var asmOrder = await env.ReloadAsync(asmOrderId);
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{asmOrderId}/status",
            new { status = OrderStatus.Confirmed, rowVersion = asmOrder.RowVersion }))
            asmOrder = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{asmOrderId}/payments",
            new { method = OrderPaymentMethod.InstaPay, amount = asmOrder.UpfrontAmount, moneyAccountId = env.InstaPayAccountId, rowVersion = asmOrder.RowVersion }))
            asmOrder = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{asmOrderId}/status",
            new { status = OrderStatus.Preparing, rowVersion = asmOrder.RowVersion }))
            asmOrder = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{asmOrderId}/status",
            new { status = OrderStatus.Shipped, rowVersion = asmOrder.RowVersion }))
            asmOrder = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{asmOrderId}/pre-delivery-refund",
            new { moneyAccountId = env.InstaPayAccountId, reason = "Cancelled shipped build", rowVersion = asmOrder.RowVersion },
            await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test")))
            asmOrder = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{asmOrderId}/status",
            new { status = OrderStatus.Cancelled, rowVersion = asmOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);

        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            Assert.Equal(AssemblyStatus.Sold, (await db.Assemblies.AsNoTracking().SingleAsync(a => a.Id == publishedAsm.Id)).Status);
            Assert.Equal(UnitStatus.PendingInspection, (await db.Units.AsNoTracking().SingleAsync(u => u.Id == asmUnitId)).Status);
        }
    }

    [Fact]
    public async Task Concurrent_idempotent_refund_and_concurrent_refund_vs_delivery_are_linearizable_with_zero_duplicates()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A Concurrency RAM", "New", 2, 1000m, 2000m));
        await env.Retail.PublishAsync(item);

        // Case A: two concurrent sessions send the exact same IdempotencyKey -> both 200 OK, single movement
        var guest = env.NewAnonymousClient();
        using var c1 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Race Refund A", phone = "01006667788", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.InstaPay,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var o1Id = (await c1.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o1 = await env.ReloadAsync(o1Id);
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o1Id}/payments",
            new { method = OrderPaymentMethod.InstaPay, amount = 1000m, moneyAccountId = env.InstaPayAccountId, rowVersion = o1.RowVersion }))
            o1 = (await r.Content.ReadFromJsonAsync<OrderView>())!;

        var stepUp1 = await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test");
        var stepUp2 = await env.StepUpAsync(env.Disburser2, "p06a-p1-disburser2@example.test");

        var t1 = TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o1Id}/pre-delivery-refund",
            new { moneyAccountId = env.InstaPayAccountId, reason = "Concurrent refund replay test", rowVersion = o1.RowVersion, idempotencyKey = "race-key-1" },
            stepUp1);
        var t2 = TestSignIn.PostJsonAsync(env.Disburser2, $"/api/v1/admin/retail/orders/{o1Id}/pre-delivery-refund",
            new { moneyAccountId = env.InstaPayAccountId, reason = "Concurrent refund replay test", rowVersion = o1.RowVersion, idempotencyKey = "race-key-1" },
            stepUp2);
        var responses = await Task.WhenAll(t1, t2);
        using var r1 = responses[0];
        using var r2 = responses[1];
        Assert.Equal(HttpStatusCode.OK, r1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, r2.StatusCode);
        Assert.Equal(0m, await env.AccountBalanceAsync(env.InstaPayAccountId));
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            Assert.Equal(1, await db.OrderPreDeliveryRefunds.CountAsync(x => x.OrderId == o1Id));
            Assert.Equal(1, await db.MoneyMovements.CountAsync(m => m.Source == MoneySource.PreDeliveryRefund && m.Reference == o1.Reference));
        }

        // Case B: concurrent pre-delivery refund vs Delivered on Preparing pickup order -> linearizable, zero 500
        using var c2 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Race Refund vs Deliver", phone = "01006667799", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.InstaPay,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var o2Id = (await c2.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o2 = await env.ReloadAsync(o2Id);
        foreach (var st in new[] { OrderStatus.Confirmed, OrderStatus.Preparing })
        {
            using var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o2Id}/status",
                new { status = st, rowVersion = o2.RowVersion });
            o2 = (await r.Content.ReadFromJsonAsync<OrderView>())!;
        }
        using (var r = await TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o2Id}/payments",
            new { method = OrderPaymentMethod.InstaPay, amount = 2000m, moneyAccountId = env.InstaPayAccountId, rowVersion = o2.RowVersion }))
            o2 = (await r.Content.ReadFromJsonAsync<OrderView>())!;

        var stepUp1B = await env.StepUpAsync(env.Disburser1, "p06a-p1-disburser1@example.test");
        var refundTask = TestSignIn.PostJsonAsync(env.Disburser1, $"/api/v1/admin/retail/orders/{o2Id}/pre-delivery-refund",
            new { moneyAccountId = env.InstaPayAccountId, reason = "Race against delivery", rowVersion = o2.RowVersion, idempotencyKey = "race-del-1" },
            stepUp1B);
        var deliverTask = TestSignIn.PostJsonAsync(env.Disburser2, $"/api/v1/admin/retail/orders/{o2Id}/status",
            new { status = OrderStatus.Delivered, rowVersion = o2.RowVersion });
        var raceRes = await Task.WhenAll(refundTask, deliverTask);
        using var refRes = raceRes[0];
        using var delRes = raceRes[1];

        Assert.NotEqual(HttpStatusCode.InternalServerError, refRes.StatusCode);
        Assert.NotEqual(HttpStatusCode.InternalServerError, delRes.StatusCode);
        // Exactly one succeeds (200) and the other gets 409!
        var statuses = new[] { refRes.StatusCode, delRes.StatusCode };
        Assert.Contains(HttpStatusCode.OK, statuses);
        Assert.Contains(HttpStatusCode.Conflict, statuses);

        var finalO2 = await env.ReloadAsync(o2Id);
        if (refRes.StatusCode == HttpStatusCode.OK)
        {
            Assert.Equal(PaymentStatus.Refunded, finalO2.PaymentStatus);
            Assert.Equal(OrderStatus.Preparing, finalO2.Status);
            Assert.Equal(0m, await env.AccountBalanceAsync(env.InstaPayAccountId));
        }
        else
        {
            Assert.Equal(OrderStatus.Delivered, finalO2.Status);
            Assert.Equal(0m, finalO2.RefundedAmount);
            Assert.Equal(2000m, await env.AccountBalanceAsync(env.InstaPayAccountId));
        }
    }
}
