using System.Net;
using System.Net.Http.Json;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 05 Package 2: Coupons (scope, timing boundaries, rounding, stacking with offers & bundles,
/// P05-BUG-07 negative-line guard, P05-BUG-08 locking/races, P05-BUG-09 permission money visibility,
/// P05-BUG-10 overflow guard, preview immutability, PG17 concurrent last-use & duplicate submit, rollback & cancel restore).
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase05CouponsTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private sealed class Env(OwnerBootstrapDatabase database, IdentityLoginApiFactory factory, MutableTimeProvider clock) : IAsyncDisposable
    {
        private readonly List<HttpClient> _clients = [];
        public OwnerBootstrapDatabase Database { get; } = database;
        public IdentityLoginApiFactory Factory { get; } = factory;
        public MutableTimeProvider Clock { get; } = clock;
        public RetailTestServices Retail { get; } = database.CreateRetailServices(clock);
        public HttpClient Anonymous => NewClient();

        public static async Task<Env> StartAsync(OwnerBootstrapPostgreSqlFixture fixture)
        {
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
            var database = await fixture.CreateDatabaseAsync();
            var factory = new IdentityLoginApiFactory(database.ConnectionString, configureTestServices: services =>
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(clock);
                services.RemoveAll<IDbContextFactory<RetailDbContext>>();
                services.AddDbContextFactory<RetailDbContext>(options => options.UseNpgsql(database.ConnectionString));
                services.RemoveAll<IDbContextFactory<CatalogDbContext>>();
                services.AddDbContextFactory<CatalogDbContext>(options => options.UseNpgsql(database.ConnectionString));
                services.RemoveAll<IDbContextFactory<StorefrontDbContext>>();
                services.AddDbContextFactory<StorefrontDbContext>(options => options.UseNpgsql(database.ConnectionString));
            });

            var env = new Env(database, factory, clock);
            await env.BootstrapAsync();
            return env;
        }

        private async Task BootstrapAsync()
        {
            var bootstrapActor = await EmailCodeSignInTests.CreateAccountAsync(Database, "p05-c-setup@example.test", verified: true, active: true,
                roleCode: "p05-c-setup-role", "System.StoreSettings");
            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط والأحكام", "Terms and Conditions", "نص الشروط", "Terms body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, bootstrapActor);
        }

        public HttpClient NewClient()
        {
            var client = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(client);
            return client;
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    [Fact]
    public async Task Coupon_timing_boundaries_rounding_stacking_with_offer_and_overflow_guards_work()
    {
        await using var env = await Env.StartAsync(fixture);
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-c-admin@example.test", verified: true, active: true,
            roleCode: "p05-c-admin-role", "System.StoreSettings", "Finance.ViewReports");
        var admin = env.NewClient();
        await TestSignIn.SignInAsync(admin, env.Factory.Services, "p05-c-admin@example.test");

        // P05-BUG-10: Overflow & precision guards on rules and CheckAsync
        Assert.Equal(400, await StatusCodeAsync(() => env.Retail.Coupons.CheckAsync(new CouponCheckRequest("ANY", 1_000_000_000m))));
        Assert.Equal(400, await StatusCodeAsync(() => env.Retail.Coupons.CheckAsync(new CouponCheckRequest("ANY", 10.005m))));
        Assert.Equal(400, await StatusCodeAsync(() => env.Retail.Coupons.CheckAsync(new CouponCheckRequest("ANY", -0.01m))));
        Assert.Equal(400, await StatusCodeAsync(() => env.Retail.Coupons.CreateAsync(
            new CouponInput("HUGEAMT", "Ad", CouponDiscountKind.Amount, 1_000_000_000m))));
        var maxPercentCoupon = new Coupon { Code = "MAX90", SourceName = "S", DiscountKind = CouponDiscountKind.Percent, DiscountValue = 90m };
        Assert.True(CouponRules.Discount(maxPercentCoupon, decimal.MaxValue) > 0m);

        // Seed published item: Alone = 1000, Cost = 600, Active Offer = 850
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("Stack GPU", "New", 5, 600m, 900m, AloneExtra: 100m));
        await env.Retail.PublishAsync(gpu);

        var now = env.Clock.GetUtcNow();
        using var offerRes = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض تداخل",
            titleEn = "Stack Offer",
            startsAtUtc = now.AddMinutes(-5),
            endsAtUtc = now.AddHours(4),
            priority = 5,
            items = new object[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 850m } }
        });
        Assert.Equal(HttpStatusCode.OK, offerRes.StatusCode);
        var offer = (await offerRes.Content.ReadFromJsonAsync<OfferView>())!;
        using var pubRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion });
        Assert.Equal(HttpStatusCode.OK, pubRes.StatusCode);

        // Coupon starts at +1h, ends at +2h, 15% capped at 100, MinOrderTotal = 850, AllowWithOffers = true (P05-DEC-03 explicit opt-in)
        var starts = now.AddHours(1);
        var ends = now.AddHours(2);
        var coupon = await env.Retail.Coupons.CreateAsync(new CouponInput(
            "WIN15", "TikTok", CouponDiscountKind.Percent, 15m, MaxDiscount: 100m, MinOrderTotal: 850m,
            MaxUses: 2, OncePerCustomer: true, StartsAtUtc: starts, EndsAtUtc: ends, AllowWithOffers: true));

        // 1s before start -> NotStarted
        env.Clock.Advance(starts.AddSeconds(-1) - env.Clock.GetUtcNow());
        var beforeStart = await env.Retail.Coupons.CheckAsync(new CouponCheckRequest("WIN15", 850m));
        Assert.Equal((CouponProblem.NotStarted, 0m), (beforeStart.Problem, beforeStart.Discount));

        // Exact StartsAtUtc -> Valid (15% of 850 = 127.50 -> capped at 100)
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        var atStart = await env.Retail.Coupons.CheckAsync(new CouponCheckRequest("WIN15", 850m));
        Assert.Equal((null, 100m), (atStart.Problem, atStart.Discount));

        // Preview calls must NEVER consume uses
        for (var i = 0; i < 4; i++)
        {
            using var checkHttp = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/coupons/check",
                new { code = "win15", orderTotal = 850m, phone = "01011112222" });
            Assert.Equal(HttpStatusCode.OK, checkHttp.StatusCode);
            var body = (await checkHttp.Content.ReadFromJsonAsync<CouponCheckView>())!;
            Assert.Equal((null, 100m), (body.Problem, body.Discount));
        }
        Assert.Equal(0, (await env.Retail.Coupons.ListAsync(true)).Single(c => c.Id == coupon.Id).Uses);

        // Checkout with active offer (1000 -> 850) + coupon WIN15 (100 off 850 = 750) -> no double discount
        using var orderRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Stack Buyer", phone = "01011112222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "win15",
            items = new object[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, orderRes.StatusCode);
        var order = (await orderRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(("WIN15", 100m, 750m), (order.CouponCode, order.CouponDiscount, order.Subtotal));
        var line = Assert.Single(order.Items);
        Assert.Equal((1000m, 850m, 150m, 250m), (line.OriginalUnitPrice, line.OfferUnitPrice, line.OfferDiscountAmount, line.DiscountAmount));

        // 1s before EndsAtUtc -> still valid for second customer
        env.Clock.Advance(ends.AddSeconds(-1) - env.Clock.GetUtcNow());
        var beforeEnd = await env.Retail.Coupons.CheckAsync(new CouponCheckRequest("WIN15", 850m, "01099998888"));
        Assert.Null(beforeEnd.Problem);

        // Exact EndsAtUtc -> Expired (half-open [StartsAt, EndsAt))
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        var atEnd = await env.Retail.Coupons.CheckAsync(new CouponCheckRequest("WIN15", 850m, "01099998888"));
        Assert.Equal((CouponProblem.Expired, 0m), (atEnd.Problem, atEnd.Discount));
    }

    [Fact]
    public async Task P05_BUG_07_order_discount_allocation_never_creates_negative_net_line_even_with_zero_net_trailing_line()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);

        // Use 0m acquisition cost here so P05-DEC-03 per-unit cost floor allows exercising the exact 0.01-remaining zero-trailing-line math.
        var a = await retail.ReceiveItemAsync(new ReceiptLine("Paid A", "New", 3, 0m, 100m));
        var b = await retail.ReceiveItemAsync(new ReceiptLine("Tiny B", "New", 3, 0m, 0.02m));
        var c = await retail.ReceiveItemAsync(new ReceiptLine("Free C", "New", 3, 0m, 100m));
        await retail.Coupons.CreateAsync(new CouponInput("FULL100", "Promo", CouponDiscountKind.Amount, 100.01m, OncePerCustomer: false));

        // Line C is 100% discounted at POS (salePrice = 0m -> net = 0m), positioned LAST!
        // Total net before coupon = 100 + 0.02 + 0 = 100.02; coupon takes 100.01 -> must never push Free C below 0!
        var sale = new PosSaleRequest(
            Customer, OrderFulfillment.Pickup, null,
            [
                new OrderLineRequest(a.Id, null, 1, OrderPriceOption.Alone, SalePrice: 100m),
                new OrderLineRequest(b.Id, null, 1, OrderPriceOption.Alone, SalePrice: 0.02m),
                new OrderLineRequest(c.Id, null, 1, OrderPriceOption.Alone, SalePrice: 0m)
            ],
            Payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 0.01m)],
            CouponCode: "FULL100");
        var order = await retail.PosAsync(sale, PosUnlimited);

        Assert.Equal(100.01m, order.CouponDiscount);
        Assert.Equal(0.01m, order.Subtotal);
        Assert.All(order.Items, item => Assert.True(item.LineTotal - item.DiscountAmount >= 0m,
            $"Line {item.Name} went negative: {item.LineTotal} - {item.DiscountAmount}"));
        var freeLine = order.Items.Single(i => i.StockItemId == c.Id);
        Assert.Equal(0m, freeLine.LineTotal - freeLine.DiscountAmount);
        Assert.Equal(200.01m, order.Items.Sum(i => i.DiscountAmount)); // 100 POS discount on C + 100.01 coupon
    }

    [Fact]
    public async Task PG17_concurrent_last_use_and_duplicate_customer_submit_and_delete_race_never_double_redeem_or_500()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);
        var gpu = await retail.PublishedItemAsync("Race GPU", 20, 1000m);

        // 1. Concurrent last-use race: MaxUses = 1, 6 distinct customers racing simultaneously
        await retail.Coupons.CreateAsync(new CouponInput("LAST1", "Flash", CouponDiscountKind.Amount, 150m, MaxUses: 1, OncePerCustomer: false));
        var lastUseTasks = Enumerable.Range(1, 6).Select(i => Task.Run(async () =>
        {
            var svc = database.CreateRetailServices(clock);
            try
            {
                var order = await svc.CheckoutAsync(Checkout([StockLine(gpu.Id)], phone: $"0102000000{i}") with { CouponCode = "LAST1" });
                return (Ok: true, Problem: (string?)null, OrderId: (Guid?)order.Id);
            }
            catch (RetailException ex) when (ex.StatusCode == 400 && ex.Errors?.TryGetValue("couponCode", out var errs) == true)
            {
                return (Ok: false, Problem: errs.FirstOrDefault(), OrderId: (Guid?)null);
            }
        })).ToArray();
        var lastUseResults = await Task.WhenAll(lastUseTasks);
        Assert.Equal(1, lastUseResults.Count(r => r.Ok));
        Assert.Equal(5, lastUseResults.Count(r => !r.Ok && r.Problem == CouponProblem.UsedUp));
        Assert.Equal(1, (await retail.Coupons.ListAsync(true)).Single(c => c.Code == "LAST1").Uses);

        // 2. Concurrent duplicate submit / retry for same customer (OncePerCustomer = true, mixed phone formats)
        await retail.Coupons.CreateAsync(new CouponInput("ONCE1", "Influencer", CouponDiscountKind.Percent, 10m, MaxUses: 10, OncePerCustomer: true));
        string[] samePhones = ["01098765432", "+201098765432", "00201098765432", "+20 109 876 5432", "010-9876-5432"];
        var retryTasks = samePhones.Select(phone => Task.Run(async () =>
        {
            var svc = database.CreateRetailServices(clock);
            try
            {
                await svc.CheckoutAsync(Checkout([StockLine(gpu.Id)], phone: phone) with { CouponCode = "ONCE1" });
                return (Ok: true, Problem: (string?)null);
            }
            catch (RetailException ex) when (ex.StatusCode == 400 && ex.Errors?.TryGetValue("couponCode", out var errs) == true)
            {
                return (Ok: false, Problem: errs.FirstOrDefault());
            }
        })).ToArray();
        var retryResults = await Task.WhenAll(retryTasks);
        Assert.Equal(1, retryResults.Count(r => r.Ok));
        Assert.Equal(4, retryResults.Count(r => !r.Ok && r.Problem == CouponProblem.AlreadyUsed));
        Assert.Equal(1, (await retail.Coupons.ListAsync(true)).Single(c => c.Code == "ONCE1").Uses);

        // 3. P05-BUG-08: Concurrent duplicate coupon code creation returns 400 (never 500 23505)
        var dupCreateTasks = Enumerable.Range(0, 4).Select(_ => Task.Run(async () =>
        {
            var svc = database.CreateRetailServices(clock);
            try
            {
                await svc.Coupons.CreateAsync(new CouponInput("RACECODE", "Ad", CouponDiscountKind.Amount, 50m));
                return 200;
            }
            catch (RetailException ex)
            {
                return ex.StatusCode;
            }
        })).ToArray();
        var dupCodes = await Task.WhenAll(dupCreateTasks);
        Assert.Equal(1, dupCodes.Count(c => c == 200));
        Assert.Equal(3, dupCodes.Count(c => c == 400));

        // 4. P05-BUG-08: Concurrent DeleteAsync vs RedeemAsync serializes cleanly (zero 500)
        var raceCoupon = await retail.Coupons.CreateAsync(new CouponInput("DELRACE", "Ad", CouponDiscountKind.Amount, 50m, OncePerCustomer: false));
        var deleteTask = Task.Run(async () =>
        {
            var svc = database.CreateRetailServices(clock);
            try { await svc.Coupons.DeleteAsync(raceCoupon.Id); return 204; }
            catch (RetailException ex) { return ex.StatusCode; }
        });
        var redeemTask = Task.Run(async () =>
        {
            var svc = database.CreateRetailServices(clock);
            try { await svc.CheckoutAsync(Checkout([StockLine(gpu.Id)], phone: "01122334455") with { CouponCode = "DELRACE" }); return 200; }
            catch (RetailException ex) { return ex.StatusCode; }
        });
        var (delStatus, redStatus) = (await deleteTask, await redeemTask);
        Assert.True((delStatus == 204 && redStatus == 400) || (delStatus == 409 && redStatus == 200),
            $"Unexpected Delete/Redeem outcome: delete={delStatus}, redeem={redStatus}");
    }

    [Fact]
    public async Task Failed_pos_sale_rolls_back_coupon_use_and_customer_cancel_and_reservation_expiry_restore_coupon_use()
    {
        await using var env = await Env.StartAsync(fixture);
        var customerId = await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-buyer@example.test", verified: true, active: true,
            roleCode: "Customer");
        var customerClient = env.NewClient();
        await TestSignIn.SignInAsync(customerClient, env.Factory.Services, "p05-buyer@example.test");

        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("Rollback GPU", "New", 1, 500m, 1000m));
        await env.Retail.PublishAsync(item);
        await env.Retail.Coupons.CreateAsync(new CouponInput("SAFE1", "Campaign", CouponDiscountKind.Amount, 100m, MaxUses: 1, OncePerCustomer: true));

        // 1. POS failure & rollback: valid coupon, but payment method is valid and amount fails OR confirm fails (only 1 unit, requesting 2 -> 409)
        var failingPos = new PosSaleRequest(
            Customer, OrderFulfillment.Pickup, null,
            [new OrderLineRequest(item.Id, null, 2, OrderPriceOption.Alone, SalePrice: 1000m)],
            Payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 1900m)],
            CouponCode: "SAFE1", Confirm: true);
        Assert.Equal(409, await StatusCodeAsync(() => env.Retail.PosAsync(failingPos, PosUnlimited)));
        Assert.Equal(0, (await env.Retail.Coupons.ListAsync(true)).Single(c => c.Code == "SAFE1").Uses);

        // Also test rollback when coupon already passed RedeemAsync and later payment validation fails (negative payment -> 400 before SaveChanges, OR confirm fails on blacklisted unpaid -> 409)
        await env.Retail.Blacklist.AddAsync(new BlacklistRequest(null, "Blocked", "01077776666", null, null, "No-show"), customerId);
        var blacklistedFail = new PosSaleRequest(
            new OrderCustomer("Blocked", "01077776666", true), OrderFulfillment.Pickup, null,
            [new OrderLineRequest(item.Id, null, 1, OrderPriceOption.Alone, SalePrice: 1000m)],
            Payments: [], CouponCode: "SAFE1", Confirm: true);
        Assert.Equal(409, await StatusCodeAsync(() => env.Retail.PosAsync(blacklistedFail, PosUnlimited)));
        Assert.Equal(0, (await env.Retail.Coupons.ListAsync(true)).Single(c => c.Code == "SAFE1").Uses);

        // 2. Signed-in customer places order with SAFE1 -> cancels it -> coupon restored!
        using var placedRes = await TestSignIn.PostJsonAsync(customerClient, "/api/v1/orders", new
        {
            customer = new { name = "Cancel Buyer", phone = "01055551111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "SAFE1",
            items = new object[] { new { code = item.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, placedRes.StatusCode);
        var placed = (await placedRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(1, (await env.Retail.Coupons.ListAsync(true)).Single(c => c.Code == "SAFE1").Uses);

        using var cancelRes = await TestSignIn.PostJsonAsync(customerClient, $"/api/v1/orders/mine/{placed.Id}/cancel",
            new { reason = "Changed mind" });
        Assert.Equal(HttpStatusCode.OK, cancelRes.StatusCode);
        Assert.Equal(0, (await env.Retail.Coupons.ListAsync(true)).Single(c => c.Code == "SAFE1").Uses);

        // 3. Another customer now uses SAFE1, order is confirmed with auto-release reservation, reservation expires -> coupon restored again!
        var second = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id)], phone: "01055552222") with { CouponCode = "SAFE1" });
        await env.Retail.OrderStatus.UpdateStatusAsync(second.Id, new OrderStatusRequest(OrderStatus.Confirmed, null, second.RowVersion),
            customerId, new ReservationPolicy(1, AutoRelease: true), new InvoicePolicy("INV", null, BusinessZone));
        Assert.Equal(1, (await env.Retail.Coupons.ListAsync(true)).Single(c => c.Code == "SAFE1").Uses);

        env.Clock.Advance(TimeSpan.FromHours(2));
        var released = await env.Retail.Fulfillment.ProcessExpiredReservationsAsync();
        Assert.Equal(1, released);
        Assert.Equal(0, (await env.Retail.Coupons.ListAsync(true)).Single(c => c.Code == "SAFE1").Uses);

        // Original customer can now redeem SAFE1 cleanly
        var finalOrder = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id)], phone: "01055551111") with { CouponCode = "SAFE1" });
        Assert.Equal(("SAFE1", 100m), (finalOrder.CouponCode, finalOrder.CouponDiscount));
    }

    [Fact]
    public async Task P05_BUG_09_coupon_admin_endpoints_enforce_custom_permissions_and_money_visibility_on_list_create_and_update()
    {
        await using var env = await Env.StartAsync(fixture);
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-c-settings@example.test", verified: true, active: true,
            roleCode: "p05-c-settings-role", "System.StoreSettings");
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-c-finance@example.test", verified: true, active: true,
            roleCode: "p05-c-finance-role", "System.StoreSettings", "Finance.ViewReports");
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-c-denied@example.test", verified: true, active: true,
            roleCode: "p05-c-denied-role", "Sales.ViewOrders", "Finance.ViewReports");

        var settingsOnly = env.NewClient();
        await TestSignIn.SignInAsync(settingsOnly, env.Factory.Services, "p05-c-settings@example.test");
        var withFinance = env.NewClient();
        await TestSignIn.SignInAsync(withFinance, env.Factory.Services, "p05-c-finance@example.test");
        var denied = env.NewClient();
        await TestSignIn.SignInAsync(denied, env.Factory.Services, "p05-c-denied@example.test");

        Assert.Equal(HttpStatusCode.Forbidden, (await denied.GetAsync("/api/v1/admin/retail/coupons")).StatusCode);

        // Create with settingsOnly -> Revenue/DiscountGiven must be null
        using var createNoFin = await TestSignIn.PostJsonAsync(settingsOnly, "/api/v1/admin/retail/coupons",
            new CouponInput("PERM10", "Ad", CouponDiscountKind.Percent, 10m));
        Assert.Equal(HttpStatusCode.OK, createNoFin.StatusCode);
        var created = (await createNoFin.Content.ReadFromJsonAsync<CouponView>())!;
        Assert.Null(created.Revenue);
        Assert.Null(created.DiscountGiven);

        // Use coupon on a real order
        var item = await env.Retail.PublishedItemAsync("Perm GPU", 3, 1000m);
        await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id)], phone: "01044445555") with { CouponCode = "PERM10" });

        // Update with Finance.ViewReports -> MUST return real Revenue (900) and DiscountGiven (100) (P05-BUG-09!)
        using var updFin = await TestSignIn.SendJsonAsync(withFinance, HttpMethod.Put, $"/api/v1/admin/retail/coupons/{created.Id}",
            new CouponInput("PERM10", "Ad Updated", CouponDiscountKind.Percent, 10m, RowVersion: created.RowVersion));
        Assert.Equal(HttpStatusCode.OK, updFin.StatusCode);
        var updatedFin = (await updFin.Content.ReadFromJsonAsync<CouponView>())!;
        Assert.Equal((1, 900m, 100m), (updatedFin.Uses, updatedFin.Revenue, updatedFin.DiscountGiven));

        // Update without Finance.ViewReports -> MUST redact Revenue and DiscountGiven (null)
        using var updNoFin = await TestSignIn.SendJsonAsync(settingsOnly, HttpMethod.Put, $"/api/v1/admin/retail/coupons/{created.Id}",
            new CouponInput("PERM10", "Ad Updated 2", CouponDiscountKind.Percent, 10m, RowVersion: updatedFin.RowVersion));
        Assert.Equal(HttpStatusCode.OK, updNoFin.StatusCode);
        var updatedNoFin = (await updNoFin.Content.ReadFromJsonAsync<CouponView>())!;
        Assert.Equal(1, updatedNoFin.Uses);
        Assert.Null(updatedNoFin.Revenue);
        Assert.Null(updatedNoFin.DiscountGiven);
    }
}
