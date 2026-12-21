using System.Net;
using System.Net.Http.Json;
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
/// Phase 06 Package 2: Atomic reservation at Confirmed, zero reservation in cart/New, concurrent HTTP sessions
/// on last unit / multi-item pools / reversed builds / DisplayOnly / multi-copy builds, single-release ownership safety,
/// reservation expiry boundaries (TimeProvider), concurrency between expiry and Preparing/Cancel/SetReservation, and Todo cleanup.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase06Package2ReservationTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private sealed class Env(OwnerBootstrapDatabase database, IdentityLoginApiFactory factory, MutableTimeProvider clock) : IAsyncDisposable
    {
        private readonly List<HttpClient> _clients = [];
        public OwnerBootstrapDatabase Database { get; } = database;
        public IdentityLoginApiFactory Factory { get; } = factory;
        public MutableTimeProvider Clock { get; } = clock;
        public RetailTestServices Retail { get; } = database.CreateRetailServices(clock);
        public Guid Admin1Id { get; private set; }
        public Guid Admin2Id { get; private set; }
        public HttpClient Admin1 { get; private set; } = null!;
        public HttpClient Admin2 { get; private set; } = null!;
        public Guid CashAccountId { get; private set; }

        public static async Task<Env> StartAsync(OwnerBootstrapPostgreSqlFixture fixture)
        {
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 14, 0, 0, TimeSpan.Zero));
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
            Admin1Id = await AdminApiFactory.StaffAsync(Database, "p06-p2-admin1@example.test",
                "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.ViewCustomerContact",
                "Finance.VerifyPayment", "Finance.ViewVaults", "Inventory.View", "Inventory.ViewCosts");
            Admin2Id = await AdminApiFactory.StaffAsync(Database, "p06-p2-admin2@example.test",
                "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.ViewCustomerContact", "Finance.VerifyPayment");
            Admin1 = await AdminApiFactory.SignedInAsync(Factory, "p06-p2-admin1@example.test");
            Admin2 = await AdminApiFactory.SignedInAsync(Factory, "p06-p2-admin2@example.test");
            _clients.Add(Admin1);
            _clients.Add(Admin2);

            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط", "Terms", "نص", "Body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, Admin1Id);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Sales with { ReservationHours = 2, ReservationAutoRelease = false }, current.RowVersion, Admin1Id);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Payment with { ShippingPaidUpfront = false, DepositRequired = false }, current.RowVersion, Admin1Id);

            await using var db = await Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
            CashAccountId = (await db.MoneyAccounts.AsNoTracking().FirstAsync(a => a.Kind == MoneyAccountKind.Cash && a.IsActive)).Id;
        }

        public HttpClient NewAnonymousClient()
        {
            var client = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(client);
            return client;
        }

        public async Task<OrderView> ReloadOrderAsync(Guid id) =>
            (await Retail.Orders.GetAdminOrderDetailAsync(id, false)).Order;

        public async Task<int> AvailableCountAsync(Guid stockItemId) =>
            (await Retail.StockItems.GetAsync(stockItemId, true, true)).AvailableCount;

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    private static object PickupOrderPayload(string[] codes, string phone, string? couponCode = null, string? email = null) => new
    {
        customer = new { name = "Buyer", phone, phoneHasWhatsApp = true, email },
        fulfillmentMethod = OrderFulfillment.Pickup,
        paymentMethod = OrderPaymentMethod.CashOnDelivery,
        items = codes.Select(c => new { code = c, quantity = 1 }).ToArray(),
        termsAccepted = true,
        couponCode
    };

    [Fact]
    public async Task Cart_and_New_do_not_reserve_and_concurrent_confirm_on_last_unit_succeeds_once_with_zero_partial_effects()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("Last Unit RTX 4080", 1, 5000m);
        await env.Retail.Coupons.CreateAsync(new CouponInput(
            "LAST100", "P06", CouponDiscountKind.Amount, 100m, MaxUses: 2, OncePerCustomer: true, IsActive: true));

        var guest = env.NewAnonymousClient();
        // Cart evaluate does NOT reserve
        using var evalResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = item.Code, quantity = 1 } },
            fulfillmentMethod = OrderFulfillment.Pickup
        });
        Assert.Equal(HttpStatusCode.OK, evalResp.StatusCode);
        Assert.Equal(1, await env.AvailableCountAsync(item.Id));

        // Two New orders on the same last unit both succeed and hold 0 stock
        using var r1 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", PickupOrderPayload([item.Code], "01001110001", "LAST100"));
        using var r2 = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", PickupOrderPayload([item.Code], "01001110002", "LAST100"));
        Assert.Equal(HttpStatusCode.OK, r1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, r2.StatusCode);
        var o1 = (await r1.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        var o2 = (await r2.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(1, await env.AvailableCountAsync(item.Id));

        var d1 = await env.ReloadOrderAsync(o1.Id);
        var d2 = await env.ReloadOrderAsync(o2.Id);

        // Two separate staff HTTP sessions concurrently confirm the 2 orders competing for the last unit
        var c1Task = TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{o1.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = d1.RowVersion });
        var c2Task = TestSignIn.PostJsonAsync(env.Admin2, $"/api/v1/admin/retail/orders/{o2.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = d2.RowVersion });
        var results = await Task.WhenAll(c1Task, c2Task);
        using var res1 = results[0];
        using var res2 = results[1];

        var codes = new[] { res1.StatusCode, res2.StatusCode }.OrderBy(c => (int)c).ToArray();
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict], codes);
        Assert.Equal(0, await env.AvailableCountAsync(item.Id));

        var after1 = await env.ReloadOrderAsync(o1.Id);
        var after2 = await env.ReloadOrderAsync(o2.Id);
        var winner = after1.Status == OrderStatus.Confirmed ? after1 : after2;
        var loser = after1.Status == OrderStatus.Confirmed ? after2 : after1;

        Assert.Equal(OrderStatus.Confirmed, winner.Status);
        Assert.NotNull(winner.ReservedUntilUtc);
        Assert.Single(Assert.Single(winner.Items).Components);

        // Loser must have ZERO partial effects
        Assert.Equal(OrderStatus.New, loser.Status);
        Assert.Null(loser.ReservedUntilUtc);
        Assert.Empty(Assert.Single(loser.Items).Components);
        Assert.Equal(0m, loser.PaidAmount);

        // Cancelling winner releases the unit once and frees coupon usage
        using var cancelWin = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{winner.Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = winner.RowVersion });
        Assert.Equal(HttpStatusCode.OK, cancelWin.StatusCode);
        Assert.Equal(1, await env.AvailableCountAsync(item.Id));

        // Now loser can confirm cleanly!
        using var confirmLoser = await TestSignIn.PostJsonAsync(env.Admin2, $"/api/v1/admin/retail/orders/{loser.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = loser.RowVersion });
        Assert.Equal(HttpStatusCode.OK, confirmLoser.StatusCode);
        Assert.Equal(0, await env.AvailableCountAsync(item.Id));
    }

    [Fact]
    public async Task P06_BUG_06_concurrent_confirm_on_reversed_builds_and_shared_multi_item_pools_has_zero_deadlocks_and_zero_false_409_livelocks()
    {
        await using var env = await Env.StartAsync(fixture);
        var guest = env.NewAnonymousClient();

        // Part A: Reversed multi-build orders ([B1, B2] vs [B2, B1]) across 6 concurrent pairs -> ZERO 500 deadlocks, always 1x 200 + 1x 409
        for (var round = 0; round < 6; round++)
        {
            var partA = await env.Retail.ReceiveItemAsync(new ReceiptLine($"BldA-{round}", "New", 1, 500m, 900m));
            var partB = await env.Retail.ReceiveItemAsync(new ReceiptLine($"BldB-{round}", "New", 1, 500m, 900m));
            var uA = (await env.Retail.StockItems.GetAsync(partA.Id, true, true)).Units.Single().Id;
            var uB = (await env.Retail.StockItems.GetAsync(partB.Id, true, true)).Units.Single().Id;

            var b1Draft = await env.Retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest($"Build1-{round}", [uA]));
            var b1Edit = await env.Retail.Assemblies.UpdateAssemblyAsync(b1Draft.Id, new AssemblyUpdateRequest($"Build1-{round}", "تجميعة 1", "Build 1", 1000m, b1Draft.RowVersion));
            var b1 = await env.Retail.Assemblies.SetAssemblyPublishedAsync(b1Edit.Id, true, b1Edit.RowVersion);

            var b2Draft = await env.Retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest($"Build2-{round}", [uB]));
            var b2Edit = await env.Retail.Assemblies.UpdateAssemblyAsync(b2Draft.Id, new AssemblyUpdateRequest($"Build2-{round}", "تجميعة 2", "Build 2", 1000m, b2Draft.RowVersion));
            var b2 = await env.Retail.Assemblies.SetAssemblyPublishedAsync(b2Edit.Id, true, b2Edit.RowVersion);

            var ord1 = await env.Retail.CheckoutAsync(Checkout([BuildLine(b1.Id), BuildLine(b2.Id)], OrderFulfillment.Pickup));
            var ord2 = await env.Retail.CheckoutAsync(Checkout([BuildLine(b2.Id), BuildLine(b1.Id)], OrderFulfillment.Pickup));

            var t1 = TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord1.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = ord1.RowVersion });
            var t2 = TestSignIn.PostJsonAsync(env.Admin2, $"/api/v1/admin/retail/orders/{ord2.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = ord2.RowVersion });
            var pair = await Task.WhenAll(t1, t2);
            using var p1 = pair[0];
            using var p2 = pair[1];
            Assert.NotEqual(HttpStatusCode.InternalServerError, p1.StatusCode);
            Assert.NotEqual(HttpStatusCode.InternalServerError, p2.StatusCode);
            var pairCodes = new[] { p1.StatusCode, p2.StatusCode }.OrderBy(c => (int)c).ToArray();
            Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict], pairCodes);
        }

        // Part B: Cross-order shared multi-item pool ([S1, S2] vs [S2, S1], qty=1 each) across 8 concurrent pairs -> ZERO double-409 livelock!
        var doubleConflicts = 0;
        for (var round = 0; round < 8; round++)
        {
            var s1 = await env.Retail.PublishedItemAsync($"PoolS1-{round}", 1, 700m);
            var s2 = await env.Retail.PublishedItemAsync($"PoolS2-{round}", 1, 700m);
            var ordA = await env.Retail.CheckoutAsync(Checkout([StockLine(s1.Id, 1), StockLine(s2.Id, 1)], OrderFulfillment.Pickup));
            var ordB = await env.Retail.CheckoutAsync(Checkout([StockLine(s2.Id, 1), StockLine(s1.Id, 1)], OrderFulfillment.Pickup));

            var tA = TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ordA.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = ordA.RowVersion });
            var tB = TestSignIn.PostJsonAsync(env.Admin2, $"/api/v1/admin/retail/orders/{ordB.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = ordB.RowVersion });
            var pair = await Task.WhenAll(tA, tB);
            using var rA = pair[0];
            using var rB = pair[1];
            Assert.NotEqual(HttpStatusCode.InternalServerError, rA.StatusCode);
            Assert.NotEqual(HttpStatusCode.InternalServerError, rB.StatusCode);
            if (rA.StatusCode == HttpStatusCode.Conflict && rB.StatusCode == HttpStatusCode.Conflict)
                doubleConflicts++;
            else
            {
                var pairCodes = new[] { rA.StatusCode, rB.StatusCode }.OrderBy(c => (int)c).ToArray();
                Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict], pairCodes);
            }
        }
        Assert.Equal(0, doubleConflicts);

        // Part C: DisplayOnly build claims oldest stock & releases back to Available; Multi-copy Reserved build refills then drops to Draft on shortage
        var dispPart = await env.Retail.PublishedItemAsync("DispPart RAM", 2, 400m);
        var dispBuild = await env.Retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Display PC", []));
        var dispUpd = await env.Retail.Assemblies.UpdateAssemblyAsync(dispBuild.Id, new AssemblyUpdateRequest(
            "Display PC", "تجميعة عرض", "Display PC", 500m, dispBuild.RowVersion,
            StockMode: AssemblyStockMode.DisplayOnly));
        AssemblyView dispPlanned;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var partSvc = scope.ServiceProvider.GetRequiredService<AssemblyPartService>();
            dispPlanned = await partSvc.SetPlannedPartsAsync(dispUpd.Id, new AssemblyPlannedPartsRequest(
                [new PlannedPartInput(null, "DispPart RAM", null, null, 400m, dispPart.Id)], dispUpd.RowVersion));
        }
        var dispPub = await env.Retail.Assemblies.SetAssemblyPublishedAsync(dispPlanned.Id, true, dispPlanned.RowVersion);

        var dispOrder = await env.Retail.CheckoutAsync(Checkout([BuildLine(dispPub.Id)], OrderFulfillment.Pickup));
        using (var conf = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{dispOrder.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = dispOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, conf.StatusCode);
        Assert.Equal(1, await env.AvailableCountAsync(dispPart.Id));
        var dispConf = await env.ReloadOrderAsync(dispOrder.Id);
        using (var canc = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{dispOrder.Id}/status", new { status = OrderStatus.Cancelled, rowVersion = dispConf.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, canc.StatusCode);
        Assert.Equal(2, await env.AvailableCountAsync(dispPart.Id));

        // Multi-copy Reserved build (Copies = 2, only 1 extra unit of part1, 0 extra of part2 -> after 1 sale drops to Draft)
        var mc1 = await env.Retail.ReceiveItemAsync(new ReceiptLine("MC Part 1", "New", 2, 200m, 400m));
        var mc2 = await env.Retail.ReceiveItemAsync(new ReceiptLine("MC Part 2", "New", 1, 200m, 400m));
        var mc1Unit = (await env.Retail.StockItems.GetAsync(mc1.Id, true, true)).Units.First().Id;
        var mc2Unit = (await env.Retail.StockItems.GetAsync(mc2.Id, true, true)).Units.Single().Id;
        var mcBuild = await env.Retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("MultiCopy PC", [mc1Unit, mc2Unit]));
        var mcEdit = await env.Retail.Assemblies.UpdateAssemblyAsync(mcBuild.Id, new AssemblyUpdateRequest("MultiCopy PC", "نسخ متعددة", "MultiCopy", 900m, mcBuild.RowVersion, Copies: 2));
        var mcPub = await env.Retail.Assemblies.SetAssemblyPublishedAsync(mcEdit.Id, true, mcEdit.RowVersion);

        var mcOrder = await env.Retail.CheckoutAsync(Checkout([BuildLine(mcPub.Id)], OrderFulfillment.Pickup));
        using (var mcConf = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{mcOrder.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = mcOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, mcConf.StatusCode);
        var mcAfter = await env.Retail.Assemblies.GetAsync(mcPub.Id, includeCosts: true);
        Assert.Equal(AssemblyStatus.Draft, mcAfter.Status);
        Assert.Equal(1, mcAfter.Copies);
    }

    [Fact]
    public async Task P06_BUG_07_release_does_not_steal_unit_resold_on_newer_active_order()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("Resale Guard GPU", 1, 1500m);

        // Order 1 claims & delivers unit U1
        var ord1 = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        ord1 = await env.Retail.StatusesAsync(ord1, [OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered]);
        var unitId = Assert.Single(Assert.Single(ord1.Items).Components).UnitId;

        // Simulate unit U1 having been returned/restocked and then legitimately sold on Order 2 (Confirmed -> Sold)
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            var u = await db.Units.SingleAsync(x => x.Id == unitId);
            u.Status = UnitStatus.Available;
            await db.SaveChangesAsync();
        }
        var ord2 = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        ord2 = await env.Retail.StatusesAsync(ord2, [OrderStatus.Confirmed]);
        Assert.Equal(unitId, Assert.Single(Assert.Single(ord2.Items).Components).UnitId);

        // Now cancel Order 1 (which still references unitId in its historical components): must NOT steal unitId away from Order 2!
        var ord1Fresh = await env.ReloadOrderAsync(ord1.Id);
        using var cancelOrd1 = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord1.Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = ord1Fresh.RowVersion });
        Assert.Equal(HttpStatusCode.OK, cancelOrd1.StatusCode);

        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            var unit = await db.Units.AsNoTracking().SingleAsync(x => x.Id == unitId);
            Assert.Equal(UnitStatus.Sold, unit.Status);
        }
    }

    [Fact]
    public async Task P06_BUG_08_09_and_10_expiry_boundaries_concurrency_reswitch_auto_release_and_dashboard_todo_cleanup()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("Expiry Guard SSD", 10, 800m);

        // ReservationHours boundaries via StoreSettings (0 and 721 rejected, 1 and 720 accepted)
        using (var scope = env.Factory.Services.CreateScope())
        {
            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var cur = await settings.GetAdminAsync();
            await Assert.ThrowsAsync<StorefrontException>(() => settings.UpdateSectionAsync(cur.Sales with { ReservationHours = 0 }, cur.RowVersion, env.Admin1Id));
            await Assert.ThrowsAsync<StorefrontException>(() => settings.UpdateSectionAsync(cur.Sales with { ReservationHours = 721 }, cur.RowVersion, env.Admin1Id));
            await settings.UpdateSectionAsync(cur.Sales with { ReservationHours = 1 }, cur.RowVersion, env.Admin1Id);
            cur = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(cur.Sales with { ReservationHours = 720 }, cur.RowVersion, env.Admin1Id);
            cur = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(cur.Sales with { ReservationHours = 2, ReservationAutoRelease = false }, cur.RowVersion, env.Admin1Id);
        }

        // Order 1 (Delivery, notify-only, 2h reservation, zero upfront)
        var ord1 = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Delivery), Policy() with { UpfrontFor = (_, _) => 0m });
        using (var conf = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord1.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = ord1.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, conf.StatusCode);
        ord1 = await env.ReloadOrderAsync(ord1.Id);
        Assert.NotNull(ord1.ReservedUntilUtc);

        async Task<(int Handled, IReadOnlyList<OrderView> AutoCancelled)> RunExpiryAsync()
        {
            using var scope = env.Factory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<OrderFulfillmentService>().ExpireDueReservationsAsync();
        }
        async Task<int> ExpiredTodoCountAsync()
        {
            using var scope = env.Factory.Services.CreateScope();
            var today = DateOnly.FromDateTime(env.Clock.GetUtcNow().UtcDateTime);
            return (await scope.ServiceProvider.GetRequiredService<DashboardService>().BuildAsync(today, today, TimeZoneInfo.Utc)).Todo.ExpiredReservations;
        }

        // 1 second BEFORE expiry -> 0 handled
        env.Clock.Advance(TimeSpan.FromHours(2) - TimeSpan.FromSeconds(1));
        var beforeDue = await RunExpiryAsync();
        Assert.Equal(0, beforeDue.Handled);
        Assert.Empty(beforeDue.AutoCancelled);

        // Exact expiry instant -> run 2 concurrent ExpireDueReservationsAsync calls (P06-BUG-08!)
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        var expPair = await Task.WhenAll(RunExpiryAsync(), RunExpiryAsync());
        var totalHandled = expPair[0].Handled + expPair[1].Handled;
        Assert.Equal(1, totalHandled);

        ord1 = await env.ReloadOrderAsync(ord1.Id);
        Assert.NotNull(ord1.ReservationExpiredAtUtc);
        Assert.Single(ord1.Events, e => e.EventType == "ReservationExpired");

        // Dashboard Todo sees 1 expired reservation
        Assert.Equal(1, await ExpiredTodoCountAsync());

        // Move expired notify-only order to Preparing -> Shipped (P06-BUG-10: ReservationExpiredAtUtc must clear so Todo drops to 0!)
        using (var prep = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord1.Id}/status", new { status = OrderStatus.Preparing, rowVersion = ord1.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, prep.StatusCode);
        ord1 = await env.ReloadOrderAsync(ord1.Id);
        using (var ship = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord1.Id}/status", new { status = OrderStatus.Shipped, rowVersion = ord1.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, ship.StatusCode);
        ord1 = await env.ReloadOrderAsync(ord1.Id);
        Assert.Null(ord1.ReservedUntilUtc);
        Assert.Null(ord1.ReservationExpiredAtUtc);
        Assert.Equal(0, await ExpiredTodoCountAsync());

        // P06-BUG-09: Switching an already-expired notify-only order to AutoRelease=true (without new hours) must allow expiry to release it!
        var ord2 = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        using (var conf2 = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord2.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = ord2.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, conf2.StatusCode);
        env.Clock.Advance(TimeSpan.FromHours(2));
        var firstExp = await RunExpiryAsync();
        Assert.Equal(1, firstExp.Handled);
        ord2 = await env.ReloadOrderAsync(ord2.Id);
        Assert.NotNull(ord2.ReservationExpiredAtUtc);
        Assert.Equal(OrderStatus.Confirmed, ord2.Status);

        using (var switchAuto = await TestSignIn.SendJsonAsync(env.Admin1, HttpMethod.Put, $"/api/v1/admin/retail/orders/{ord2.Id}/reservation",
            new { hours = (int?)null, autoRelease = true, rowVersion = ord2.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, switchAuto.StatusCode);

        var secondExp = await RunExpiryAsync();
        Assert.Equal(1, secondExp.Handled);
        Assert.Single(secondExp.AutoCancelled, o => o.Id == ord2.Id);
        ord2 = await env.ReloadOrderAsync(ord2.Id);
        Assert.Equal(OrderStatus.Cancelled, ord2.Status);
        Assert.Equal(9, await env.AvailableCountAsync(item.Id)); // only ord1 (Shipped) holds 1 unit

        // Auto-release blocked when netPaid > 0 (flags once instead of cancelling)
        var ordPaid = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        using (var confPaid = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ordPaid.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = ordPaid.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, confPaid.StatusCode);
        ordPaid = await env.ReloadOrderAsync(ordPaid.Id);
        using (var setAuto = await TestSignIn.SendJsonAsync(env.Admin1, HttpMethod.Put, $"/api/v1/admin/retail/orders/{ordPaid.Id}/reservation",
            new { hours = 1, autoRelease = true, rowVersion = ordPaid.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, setAuto.StatusCode);
        ordPaid = await env.ReloadOrderAsync(ordPaid.Id);
        using (var addPay = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ordPaid.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 200m, note = "Deposit", rowVersion = ordPaid.RowVersion, moneyAccountId = env.CashAccountId }))
            Assert.Equal(HttpStatusCode.OK, addPay.StatusCode);
        env.Clock.Advance(TimeSpan.FromHours(1));
        var paidExp = await RunExpiryAsync();
        Assert.Equal(1, paidExp.Handled);
        Assert.Empty(paidExp.AutoCancelled);
        ordPaid = await env.ReloadOrderAsync(ordPaid.Id);
        Assert.Equal(OrderStatus.Confirmed, ordPaid.Status);
        Assert.NotNull(ordPaid.ReservationExpiredAtUtc);

        // Concurrency: Expiry vs SetReservationAsync / Preparing / Cancelled (ZERO HTTP 500 across 6 races!)
        for (var i = 0; i < 6; i++)
        {
            var raceOrd = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
            using (var c = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{raceOrd.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = raceOrd.RowVersion }))
                Assert.Equal(HttpStatusCode.OK, c.StatusCode);
            raceOrd = await env.ReloadOrderAsync(raceOrd.Id);
            using (var sr = await TestSignIn.SendJsonAsync(env.Admin1, HttpMethod.Put, $"/api/v1/admin/retail/orders/{raceOrd.Id}/reservation",
                new { hours = 1, autoRelease = true, rowVersion = raceOrd.RowVersion }))
                Assert.Equal(HttpStatusCode.OK, sr.StatusCode);
            raceOrd = await env.ReloadOrderAsync(raceOrd.Id);

            env.Clock.Advance(TimeSpan.FromHours(1));
            var expTask = RunExpiryAsync();
            var httpTask = (i % 3) switch
            {
                0 => TestSignIn.SendJsonAsync(env.Admin2, HttpMethod.Put, $"/api/v1/admin/retail/orders/{raceOrd.Id}/reservation",
                    new { hours = 4, autoRelease = false, rowVersion = raceOrd.RowVersion }),
                1 => TestSignIn.PostJsonAsync(env.Admin2, $"/api/v1/admin/retail/orders/{raceOrd.Id}/status",
                    new { status = OrderStatus.Preparing, rowVersion = raceOrd.RowVersion }),
                _ => TestSignIn.PostJsonAsync(env.Admin2, $"/api/v1/admin/retail/orders/{raceOrd.Id}/status",
                    new { status = OrderStatus.Cancelled, rowVersion = raceOrd.RowVersion })
            };
            await Task.WhenAll(expTask, httpTask);
            using var resp = await httpTask;
            Assert.NotEqual(HttpStatusCode.InternalServerError, resp.StatusCode);
            Assert.Contains(resp.StatusCode, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict });
        }
    }
}
