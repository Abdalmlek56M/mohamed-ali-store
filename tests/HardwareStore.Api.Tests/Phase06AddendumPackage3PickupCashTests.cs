using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authorization;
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
/// Phase 06 Addendum Package 3 (P06-DEC-04 ب):
/// Independent delegatable permission Sales.CollectPickupCash (M72) — NOT auto-inherited from Sales.FulfillStorePickup,
/// NOT auto-granted to Cashier, grants NO broader finance access, allows Cash on Pickup orders only within Remaining
/// into an active Cash vault, provides zero-balance pickup-cash-accounts endpoint, preserves Finance.VerifyPayment,
/// enforces live RBAC revocation, idempotency, and concurrency.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase06AddendumPackage3PickupCashTests(OwnerBootstrapPostgreSqlFixture fixture)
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
        public HttpClient PickupOnlyStaff { get; private set; } = null!;
        public HttpClient PickupCashStaff1 { get; private set; } = null!;
        public HttpClient PickupCashStaff2 { get; private set; } = null!;
        public HttpClient FinanceVerifier { get; private set; } = null!;
        public Guid PrimaryCashAccountId { get; private set; }
        public Guid SecondaryCashAccountId { get; private set; }
        public Guid InactiveCashAccountId { get; private set; }
        public Guid InstaPayAccountId { get; private set; }

        public static async Task<Env> StartAsync(OwnerBootstrapPostgreSqlFixture fixture)
        {
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 20, 12, 0, 0, TimeSpan.Zero));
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
            OwnerId = await EmailCodeSignInTests.CreateAccountAsync(Database, "p06a-p3-owner@example.test", verified: true, active: true,
                roleCode: "Owner", PermissionCatalog.All.ToArray());
            // Delivery/Pickup fulfiller WITHOUT Sales.CollectPickupCash
            await AdminApiFactory.StaffAsync(Database, "p06a-p3-pickuponly@example.test",
                "Sales.ViewOrders", "Sales.FulfillStorePickup");
            // Counter pickup staff WITH Sales.CollectPickupCash and ZERO finance permissions
            await AdminApiFactory.StaffAsync(Database, "p06a-p3-cash1@example.test",
                "Sales.ViewOrders", "Sales.FulfillStorePickup", "Sales.CollectPickupCash");
            await AdminApiFactory.StaffAsync(Database, "p06a-p3-cash2@example.test",
                "Sales.ViewOrders", "Sales.FulfillStorePickup", "Sales.CollectPickupCash");
            // Standard Finance.VerifyPayment staff (no Sales.CollectPickupCash)
            await AdminApiFactory.StaffAsync(Database, "p06a-p3-fin@example.test",
                "Sales.ViewOrders", "Sales.ApproveOrder", "Finance.VerifyPayment");

            Owner = await AdminApiFactory.SignedInAsync(Factory, "p06a-p3-owner@example.test");
            PickupOnlyStaff = await AdminApiFactory.SignedInAsync(Factory, "p06a-p3-pickuponly@example.test");
            PickupCashStaff1 = await AdminApiFactory.SignedInAsync(Factory, "p06a-p3-cash1@example.test");
            PickupCashStaff2 = await AdminApiFactory.SignedInAsync(Factory, "p06a-p3-cash2@example.test");
            FinanceVerifier = await AdminApiFactory.SignedInAsync(Factory, "p06a-p3-fin@example.test");
            _clients.AddRange([Owner, PickupOnlyStaff, PickupCashStaff1, PickupCashStaff2, FinanceVerifier]);

            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط", "Terms", "نص", "Body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, OwnerId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Payment with
            {
                InstaPayEnabled = true,
                InstaPayAddress = "store@instapay"
            }, current.RowVersion, OwnerId);

            await using var db = await Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
            var primaryCash = await db.MoneyAccounts.FirstAsync(a => a.Kind == MoneyAccountKind.Cash && a.IsActive);
            primaryCash.OpeningBalance = 10_000m;
            PrimaryCashAccountId = primaryCash.Id;

            var secondaryCash = new MoneyAccount
            {
                Id = Guid.CreateVersion7(),
                Name = "Counter Drawer 2",
                Kind = MoneyAccountKind.Cash,
                OpeningBalance = 5_000m,
                IsActive = true,
                SortOrder = 2,
                CreatedAtUtc = Clock.GetUtcNow().ToUniversalTime()
            };
            var inactiveCash = new MoneyAccount
            {
                Id = Guid.CreateVersion7(),
                Name = "Closed Cash Drawer",
                Kind = MoneyAccountKind.Cash,
                OpeningBalance = 9_999m,
                IsActive = false,
                SortOrder = 3,
                CreatedAtUtc = Clock.GetUtcNow().ToUniversalTime()
            };
            db.MoneyAccounts.AddRange(secondaryCash, inactiveCash);
            SecondaryCashAccountId = secondaryCash.Id;
            InactiveCashAccountId = inactiveCash.Id;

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
                    Name = "InstaPay Store",
                    Kind = MoneyAccountKind.InstaPay,
                    OpeningBalance = 7_777m,
                    IsActive = true,
                    SortOrder = 4,
                    CreatedAtUtc = Clock.GetUtcNow().ToUniversalTime()
                };
                db.MoneyAccounts.Add(instAcc);
                InstaPayAccountId = instAcc.Id;
            }
            await db.SaveChangesAsync();
        }

        public HttpClient NewAnonymousClient()
        {
            var client = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(client);
            return client;
        }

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
    public async Task Identity_M72_migration_seeds_delegatable_permission_for_owner_only_not_cashier_and_supports_down_up()
    {
        Assert.Contains("Sales.CollectPickupCash", PermissionCatalog.All);
        Assert.DoesNotContain("Sales.CollectPickupCash", PermissionCatalog.OwnerOnly);

        var database = await fixture.CreateDatabaseAsync();
        await using var db = database.CreateIdentityContext();
        Assert.False(db.Database.HasPendingModelChanges());

        // Built-in Cashier MUST NOT automatically hold Sales.CollectPickupCash
        var cashierPerms = await db.Roles.Where(r => r.Code == "Cashier")
            .SelectMany(r => r.RolePermissions)
            .Select(rp => rp.PermissionCode)
            .ToListAsync();
        Assert.Contains("Sales.FulfillStorePickup", cashierPerms);
        Assert.DoesNotContain("Sales.CollectPickupCash", cashierPerms);

        // Migrate Down M72 -> M71, seed an Owner role pre-M72, migrate Up M71 -> M72 -> Owner receives Sales.CollectPickupCash!
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync("20261219200000_M71_ApproveBelowCostOfferPermission");
        Assert.False(await db.Permissions.AnyAsync(p => p.Code == "Sales.CollectPickupCash"));

        var ownerRole = new Role { Id = Guid.CreateVersion7(), Code = "Owner", Name = "Owner" };
        db.Roles.Add(ownerRole);
        await db.SaveChangesAsync();

        await migrator.MigrateAsync("20261220070001_M72_CollectPickupCashPermission");
        Assert.False(db.Database.HasPendingModelChanges());
        Assert.True(await db.Permissions.AnyAsync(p => p.Code == "Sales.CollectPickupCash"));
        Assert.True(await db.RolePermissions.AnyAsync(rp => rp.RoleId == ownerRole.Id && rp.PermissionCode == "Sales.CollectPickupCash"));
        Assert.False(await db.RolePermissions.AnyAsync(rp => rp.Role.Code == "Cashier" && rp.PermissionCode == "Sales.CollectPickupCash"));
    }

    [Fact]
    public async Task Pickup_cash_permission_allows_natural_pickup_cash_flow_without_finance_access_or_balance_leak_and_blocks_non_cash_or_delivery()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A P3 Monitor", "New", 3, 2000m, 3000m));
        await env.Retail.PublishAsync(item);

        var guest = env.NewAnonymousClient();
        // Pickup order (3000)
        using var cp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Pickup Cash Buyer", phone = "01055551111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, cp.StatusCode);
        var pickupId = (await cp.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;

        // Delivery order (3000 + shipping)
        using var cd = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Delivery Buyer", phone = "01055552222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "C", area = "Nasr City", street = "Abbas St" },
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, cd.StatusCode);
        var deliveryId = (await cd.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;

        // 1. Staff with ONLY Sales.FulfillStorePickup (NO Sales.CollectPickupCash) gets 403 on cash options and payments
        Assert.Equal(HttpStatusCode.Forbidden, (await env.PickupOnlyStaff.GetAsync("/api/v1/admin/retail/orders/pickup-cash-accounts")).StatusCode);
        var pickupOrder = await env.ReloadAsync(pickupId);
        using (var noCashPerm = await TestSignIn.PostJsonAsync(env.PickupOnlyStaff, $"/api/v1/admin/retail/orders/{pickupId}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 1000m, rowVersion = pickupOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, noCashPerm.StatusCode);

        // 2. PickupCashStaff1 (NO finance perms) can view order + fetch active Cash vaults ONLY with ZERO balance leakage!
        using var orderDetailRes = await env.PickupCashStaff1.GetAsync($"/api/v1/admin/retail/orders/{pickupId}");
        Assert.Equal(HttpStatusCode.OK, orderDetailRes.StatusCode);

        using var optionsRes = await env.PickupCashStaff1.GetAsync("/api/v1/admin/retail/orders/pickup-cash-accounts");
        Assert.Equal(HttpStatusCode.OK, optionsRes.StatusCode);
        Assert.Contains("no-store", optionsRes.Headers.CacheControl?.ToString() ?? string.Empty);
        var rawOptionsJson = await optionsRes.Content.ReadAsStringAsync();
        Assert.DoesNotContain("balance", rawOptionsJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("openingBalance", rawOptionsJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Closed Cash Drawer", rawOptionsJson, StringComparison.Ordinal);
        Assert.DoesNotContain("InstaPay", rawOptionsJson, StringComparison.Ordinal);
        var cashOptions = JsonSerializer.Deserialize<List<CashAccountOptionView>>(rawOptionsJson, new JsonSerializerOptions { PropertyNameCaseInsensitive = true })!;
        Assert.Equal(2, cashOptions.Count);
        Assert.Contains(cashOptions, c => c.Id == env.PrimaryCashAccountId);
        Assert.Contains(cashOptions, c => c.Id == env.SecondaryCashAccountId);

        // 3. PickupCashStaff1 MUST get 403 on ALL broader finance, waive, refund, and complete endpoints!
        Assert.Equal(HttpStatusCode.Forbidden, (await env.PickupCashStaff1.GetAsync("/api/v1/admin/retail/money/accounts")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await env.PickupCashStaff1.GetAsync($"/api/v1/admin/retail/money/accounts/{env.PrimaryCashAccountId}/movements")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await env.PickupCashStaff1.GetAsync("/api/v1/admin/retail/reports/business")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await env.PickupCashStaff1.GetAsync("/api/v1/admin/dashboard")).StatusCode);
        using (var r = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/payment",
            new { paymentStatus = PaymentStatus.PendingVerification, rowVersion = pickupOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        using (var r = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/payment/waive",
            new { reason = "No access", rowVersion = pickupOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        using (var r = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/deposit/waive",
            new { reason = "No access", rowVersion = pickupOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        using (var r = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/pre-delivery-refund",
            new { moneyAccountId = env.PrimaryCashAccountId, reason = "No access", rowVersion = pickupOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        using (var r = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/complete",
            new { rowVersion = pickupOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);

        // 4. Rejects non-Cash methods on Pickup (403) and rejects Cash on Delivery order (403)
        foreach (var badMethod in new[] { OrderPaymentMethod.InstaPay, OrderPaymentMethod.Wallet, OrderPaymentMethod.BankTransfer })
        {
            using var badRes = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/payments",
                new { method = badMethod, amount = 500m, rowVersion = pickupOrder.RowVersion });
            Assert.Equal(HttpStatusCode.Forbidden, badRes.StatusCode);
        }
        var deliveryOrder = await env.ReloadAsync(deliveryId);
        using (var delRes = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{deliveryId}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 500m, moneyAccountId = env.PrimaryCashAccountId, rowVersion = deliveryOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, delRes.StatusCode);

        // 5. Rejects non-Cash vault (400), inactive Cash vault (409), and over-remaining amount (400)
        using (var wrongKind = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 500m, moneyAccountId = env.InstaPayAccountId, rowVersion = pickupOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.BadRequest, wrongKind.StatusCode);
        using (var inactiveRes = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 500m, moneyAccountId = env.InactiveCashAccountId, rowVersion = pickupOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, inactiveRes.StatusCode);
        using (var overRes = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 3001m, moneyAccountId = env.SecondaryCashAccountId, rowVersion = pickupOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.BadRequest, overRes.StatusCode);

        // 6. Natural Pickup + Cash collection succeeds into chosen active Cash vault (SecondaryCashAccountId) & default Cash vault!
        using (var p1 = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 1000m, moneyAccountId = env.SecondaryCashAccountId, rowVersion = pickupOrder.RowVersion, idempotencyKey = "p3-cash-1" }))
        {
            Assert.Equal(HttpStatusCode.OK, p1.StatusCode);
            pickupOrder = (await p1.Content.ReadFromJsonAsync<OrderView>())!;
        }
        Assert.Equal(1000m, pickupOrder.PaidAmount);
        Assert.Equal(2000m, pickupOrder.Remaining);
        Assert.Equal(6000m, await env.AccountBalanceAsync(env.SecondaryCashAccountId));

        // Omitted moneyAccountId defaults to primary active Cash vault
        using (var p2 = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{pickupId}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 2000m, rowVersion = pickupOrder.RowVersion },
            new Dictionary<string, string> { ["Idempotency-Key"] = "p3-cash-2" }))
        {
            Assert.Equal(HttpStatusCode.OK, p2.StatusCode);
            pickupOrder = (await p2.Content.ReadFromJsonAsync<OrderView>())!;
        }
        Assert.Equal(3000m, pickupOrder.PaidAmount);
        Assert.Equal(0m, pickupOrder.Remaining);
        Assert.Equal(PaymentStatus.Paid, pickupOrder.PaymentStatus);
        Assert.Equal(12_000m, await env.AccountBalanceAsync(env.PrimaryCashAccountId));

        // 7. Existing Finance.VerifyPayment path remains 100% intact for Delivery + InstaPay!
        using (var finPay = await TestSignIn.PostJsonAsync(env.FinanceVerifier, $"/api/v1/admin/retail/orders/{deliveryId}/payments",
            new { method = OrderPaymentMethod.InstaPay, amount = 500m, moneyAccountId = env.InstaPayAccountId, rowVersion = deliveryOrder.RowVersion }))
        {
            Assert.Equal(HttpStatusCode.OK, finPay.StatusCode);
            var delAfter = (await finPay.Content.ReadFromJsonAsync<OrderView>())!;
            Assert.Equal(500m, delAfter.PaidAmount);
        }
    }

    [Fact]
    public async Task Live_revocation_invalidates_session_and_removes_pickup_cash_while_idempotency_and_concurrency_prevent_double_posting()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06A P3 PSU", "New", 2, 1500m, 2500m));
        await env.Retail.PublishAsync(item);

        // 1. Concurrency + lost-response retry on Pickup order using Sales.CollectPickupCash
        var guest = env.NewAnonymousClient();
        using var c1 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Race Cash Buyer", phone = "01055553333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var o1Id = (await c1.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o1 = await env.ReloadAsync(o1Id);
        var primaryBefore = await env.AccountBalanceAsync(env.PrimaryCashAccountId);

        // Two concurrent sessions send the exact same IdempotencyKey for full remaining 2500 -> both 200 OK, single posting!
        var t1 = TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{o1Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 2500m, moneyAccountId = env.PrimaryCashAccountId, rowVersion = o1.RowVersion, idempotencyKey = "p3-race-same" });
        var t2 = TestSignIn.PostJsonAsync(env.PickupCashStaff2, $"/api/v1/admin/retail/orders/{o1Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 2500m, moneyAccountId = env.PrimaryCashAccountId, rowVersion = o1.RowVersion, idempotencyKey = "p3-race-same" });
        var res = await Task.WhenAll(t1, t2);
        using var r1 = res[0];
        using var r2 = res[1];
        Assert.Equal(HttpStatusCode.OK, r1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, r2.StatusCode);
        Assert.Equal(primaryBefore + 2500m, await env.AccountBalanceAsync(env.PrimaryCashAccountId));

        // Conflicting payload with same IdempotencyKey -> 409 IDEMPOTENCY_KEY_CONFLICT
        using (var conf = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{o1Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 2000m, moneyAccountId = env.PrimaryCashAccountId, rowVersion = o1.RowVersion, idempotencyKey = "p3-race-same" }))
        {
            Assert.Equal(HttpStatusCode.Conflict, conf.StatusCode);
            using var doc = JsonDocument.Parse(await conf.Content.ReadAsStringAsync());
            Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", doc.RootElement.GetProperty("code").GetString());
        }

        // 2. Owner creates custom role WITH Sales.CollectPickupCash -> staff collects -> Owner revokes live -> immediate 401 -> re-login gets 403!
        using var c2 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Revoke Buyer", phone = "01055554444", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { stockItemId = item.Id, quantity = 1 } },
            termsAccepted = true
        });
        var o2Id = (await c2.Content.ReadFromJsonAsync<CustomerOrderView>())!.Id;
        var o2 = await env.ReloadAsync(o2Id);

        Guid dynamicRoleId;
        await using (var idDb = await env.Factory.Services.GetRequiredService<IDbContextFactory<IdentityDbContext>>().CreateDbContextAsync())
        {
            var role = await idDb.Roles.SingleAsync(r => r.Code == "p06a-p3-cash1@example.test-role");
            dynamicRoleId = role.Id;
        }

        // Before revocation: PickupCashStaff1 collects 500 cleanly
        using (var beforeRev = await TestSignIn.PostJsonAsync(env.PickupCashStaff1, $"/api/v1/admin/retail/orders/{o2Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 500m, moneyAccountId = env.PrimaryCashAccountId, rowVersion = o2.RowVersion }))
        {
            Assert.Equal(HttpStatusCode.OK, beforeRev.StatusCode);
            o2 = (await beforeRev.Content.ReadFromJsonAsync<OrderView>())!;
        }

        // Owner revokes Sales.CollectPickupCash via live RBAC endpoint (keeps Sales.ViewOrders + Sales.FulfillStorePickup)
        var stepUp = await AdminApiFactory.StepUpAsync(env.Owner, env.Factory, "p06a-p3-owner@example.test");
        using (var revokeRes = await TestSignIn.SendJsonAsync(env.Owner, HttpMethod.Put, $"/api/v1/admin/identity/roles/{dynamicRoleId}/permissions",
            new { permissionCodes = new[] { "Sales.ViewOrders", "Sales.FulfillStorePickup" } }, stepUp))
            Assert.Equal(HttpStatusCode.OK, revokeRes.StatusCode);

        // Existing session is IMMEDIATELY invalidated (401 Unauthorized via RbacRevision bump!)
        using (var staleSessionRes = await env.PickupCashStaff1.GetAsync("/api/v1/admin/retail/orders/pickup-cash-accounts"))
            Assert.Equal(HttpStatusCode.Unauthorized, staleSessionRes.StatusCode);

        // After re-login: 403 on payments & pickup-cash-accounts, while Sales.FulfillStorePickup (Confirm) still succeeds!
        var reSignedIn = await AdminApiFactory.SignedInAsync(env.Factory, "p06a-p3-cash1@example.test");
        using (reSignedIn)
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await reSignedIn.GetAsync("/api/v1/admin/retail/orders/pickup-cash-accounts")).StatusCode);
            using var afterRevPay = await TestSignIn.PostJsonAsync(reSignedIn, $"/api/v1/admin/retail/orders/{o2Id}/payments",
                new { method = OrderPaymentMethod.Cash, amount = 500m, moneyAccountId = env.PrimaryCashAccountId, rowVersion = o2.RowVersion });
            Assert.Equal(HttpStatusCode.Forbidden, afterRevPay.StatusCode);

            using var stillCanConfirm = await TestSignIn.PostJsonAsync(reSignedIn, $"/api/v1/admin/retail/orders/{o2Id}/status",
                new { status = OrderStatus.Confirmed, rowVersion = o2.RowVersion });
            Assert.Equal(HttpStatusCode.OK, stillCanConfirm.StatusCode);
        }
    }
}
