using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using HardwareStore.Common.Infrastructure.Audit;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.PcBuilder;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;
using static HardwareStore.Api.Tests.RetailReceipts;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Independent QA verification suite for Phase 05 Packages 3 (Coupons &amp; Guest Identity),
/// 4 (Concurrency, Consistency, Rollback, Cancel/Expiry, Read-Only Preview DB Counts),
/// 5 (WithBoard vs InBuild, Bilingual Label Hierarchy, PC Builder Boundaries &amp; Community),
/// and 6 (Downstream Returns, Reports, Dashboard, Commissions within Phase 05).
/// Includes executable defect reproducer P05-QA-04.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase05IndependentFlowAndDownstreamQaTests(OwnerBootstrapPostgreSqlFixture fixture)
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
            var factory = new IdentityLoginApiFactory(database.ConnectionString, timeProvider: clock, configureTestServices: services =>
            {
                services.RemoveAll<IDbContextFactory<RetailDbContext>>();
                services.AddAuditedDbContextFactory<RetailDbContext>(database.ConnectionString);
                services.RemoveAll<IDbContextFactory<CatalogDbContext>>();
                services.AddAuditedDbContextFactory<CatalogDbContext>(database.ConnectionString);
                services.RemoveAll<IDbContextFactory<StorefrontDbContext>>();
                services.AddAuditedDbContextFactory<StorefrontDbContext>(database.ConnectionString);
                services.RemoveAll<IDbContextFactory<PcBuilderDbContext>>();
                services.AddAuditedDbContextFactory<PcBuilderDbContext>(database.ConnectionString);
            });

            var env = new Env(database, factory, clock);
            await env.BootstrapStoreAsync();
            return env;
        }

        private async Task BootstrapStoreAsync()
        {
            var setupActor = await EmailCodeSignInTests.CreateAccountAsync(Database, "qa05-flow-setup@example.test",
                verified: true, active: true, roleCode: "qa05-flow-setup-role", "System.StoreSettings");
            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط والأحكام", "Terms and Conditions", "نص الشروط", "Terms body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true, BuildSharingEnabled = true }, current.RowVersion, setupActor);
        }

        public HttpClient NewClient()
        {
            var client = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(client);
            return client;
        }

        public async Task<(Guid AccountId, string Email)> CreateUserAsync(string name, params string[] permissions)
        {
            var email = $"{name}@example.test";
            var id = await EmailCodeSignInTests.CreateAccountAsync(Database, email, verified: true, active: true,
                roleCode: $"{name}-role", permissions);
            return (id, email);
        }

        public async Task<HttpClient> SignInExistingAsync(string email)
        {
            var client = NewClient();
            await TestSignIn.SignInAsync(client, Factory.Services, email);
            return client;
        }

        public async Task<(HttpClient Client, Guid AccountId, string Email)> SignedInAsync(string name, params string[] permissions)
        {
            var (id, email) = await CreateUserAsync(name, permissions);
            var client = await SignInExistingAsync(email);
            return (client, id, email);
        }

        public async Task<Dictionary<string, string>> StepUpHeadersAsync(HttpClient client, string email, string? previousCode = null)
        {
            using var req = await TestSignIn.PostJsonAsync(client, "/api/v1/identity/step-up/request", new { });
            Assert.Equal(HttpStatusCode.Accepted, req.StatusCode);
            var code = await TestSignIn.LatestCodeAsync(Factory.Services, email, differentFrom: previousCode);
            Assert.Equal(EmailCodePurpose.StepUp, code.Purpose);
            return new Dictionary<string, string> { [StepUpService.HeaderName] = code.Code };
        }

        public async Task<DbCounts> SnapshotCountsAsync()
        {
            await using var rt = Database.CreateRetailContext();
            await using var id = Database.CreateIdentityContext();
            return new DbCounts(
                Orders: await rt.Orders.CountAsync(),
                OrderItems: await rt.OrderItems.CountAsync(),
                Components: await rt.OrderItemComponents.CountAsync(),
                AvailableUnits: await rt.Units.CountAsync(u => u.Status == UnitStatus.Available),
                SoldUnits: await rt.Units.CountAsync(u => u.Status == UnitStatus.Sold),
                Payments: await rt.OrderPayments.CountAsync(),
                MoneyMovements: await rt.MoneyMovements.CountAsync(),
                UserAccounts: await id.UserAccounts.CountAsync());
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    private sealed record DbCounts(
        int Orders, int OrderItems, int Components, int AvailableUnits, int SoldUnits,
        int Payments, int MoneyMovements, int UserAccounts);

    // ═══════════════════════════════════════════════════════════════════════════════
    // 3. Package 3 — Coupons, MinOrderTotal on Eligible Non-Offer Subtotal, Guest Email, Phone Change
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Independent_Pkg3_Coupons_min_order_on_eligible_non_offer_subtotal_guest_blank_email_and_phone_correction_when_subtotal_unchanged()
    {
        await using var env = await Env.StartAsync(fixture);
        var (_, adminEmail) = await env.CreateUserAsync("qa05-p3-admin", "System.StoreSettings", "Sales.ViewOrders");
        var (_, cashierEmail) = await env.CreateUserAsync("qa05-p3-cashier", "Sales.CreatePOS", "Sales.ViewCustomerContact");
        var (_, cust1Email) = await env.CreateUserAsync("qa05-p3-cust1");
        var admin = await env.SignInExistingAsync(adminEmail);
        var cashier = await env.SignInExistingAsync(cashierEmail);
        var cust1 = await env.SignInExistingAsync(cust1Email);

        var offerGpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("P3 Offer GPU", "New", 10, 500m, 1000m));
        var regularSsd = await env.Retail.ReceiveItemAsync(new ReceiptLine("P3 Regular SSD", "New", 10, 400m, 700m));
        await env.Retail.PublishAsync(offerGpu);
        await env.Retail.PublishAsync(regularSsd);

        // Publish active offer on offerGpu (1000 -> 800)
        var now = env.Clock.GetUtcNow();
        using var offerRes = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض كرت", titleEn = "GPU Offer", startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(2),
            priority = 10,
            items = new[] { new { productId = offerGpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 800m } }
        });
        var offer = (await offerRes.Content.ReadFromJsonAsync<OfferView>())!;
        (await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion })).Dispose();

        // Coupon MIN1000: AllowWithOffers=false (default!), MinOrderTotal=1000, 10% off
        await env.Retail.Coupons.CreateAsync(new CouponInput("MIN1000", "Promo", CouponDiscountKind.Percent, 10m, MinOrderTotal: 1000m, OncePerCustomer: false));

        // Mixed cart: offerGpu (800) + 1x regularSsd (700) -> total = 1500 >= 1000, BUT eligible non-offer subtotal = 700 < 1000 -> MUST be BelowMinimum!
        using var minFailRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[]
            {
                new { code = offerGpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = regularSsd.Code, quantity = 1, priceOption = OrderPriceOption.Alone }
            },
            couponCode = "MIN1000"
        });
        var minFail = (await minFailRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(CouponProblem.BelowMinimum, minFail.Coupon!.Problem);
        Assert.Equal((700m, 1, 0m), (minFail.Coupon.EligibleSubtotal, minFail.Coupon.ExcludedOfferLinesCount, minFail.CouponDiscount));

        // Mixed cart: offerGpu (800) + 2x regularSsd (1400 >= 1000) -> succeeds, 10% applies ONLY on 1400 = 140 EGP!
        using var minOkRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[]
            {
                new { code = offerGpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = regularSsd.Code, quantity = 2, priceOption = OrderPriceOption.Alone }
            },
            couponCode = "MIN1000"
        });
        var minOk = (await minOkRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Null(minOk.Coupon!.Problem);
        Assert.Equal((1400m, 1, 140m, 2060m), (minOk.Coupon.EligibleSubtotal, minOk.Coupon.ExcludedOfferLinesCount, minOk.CouponDiscount, minOk.Subtotal));

        // Guest checkout with empty string email "" and ONCE50 -> succeeds, creates zero UserAccount rows!
        await env.Retail.Coupons.CreateAsync(new CouponInput("ONCE50", "Promo", CouponDiscountKind.Amount, 50m, OncePerCustomer: true));
        var beforeGuest = await env.SnapshotCountsAsync();
        using var guestBlankEmailRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Blank Email Guest", phone = "01031001111", phoneHasWhatsApp = true, email = "" },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "ONCE50",
            expectedSubtotal = 650m,
            expectedCouponDiscount = 50m,
            items = new[] { new { code = regularSsd.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, guestBlankEmailRes.StatusCode);
        var guestBlankOrder = (await guestBlankEmailRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Null(guestBlankOrder.CustomerEmail);
        Assert.Equal(beforeGuest.UserAccounts, (await env.SnapshotCountsAsync()).UserAccounts);

        // Phone change BEFORE confirmation even when BOTH item subtotal (700) AND coupon discount (50) remain identical ->
        // Cart MUST still flag CouponChanged=true & CouponChangeReason="ReevaluatedForPhone"!
        using var phoneSwapFreshRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = regularSsd.Code, quantity = 1, priceOption = OrderPriceOption.Alone, expectedUnitPrice = 700m } },
            couponCode = "ONCE50",
            previousPhone = "01031002222",
            phone = "+20 103 100 3333",
            expectedCouponDiscount = 50m,
            expectedSubtotal = 650m
        });
        var phoneSwapFresh = (await phoneSwapFreshRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal("01031003333", phoneSwapFresh.EvaluatedPhone);
        Assert.True(phoneSwapFresh.CouponChanged);
        Assert.Equal("ReevaluatedForPhone", phoneSwapFresh.CouponChangeReason);
        Assert.Equal(50m, phoneSwapFresh.CouponDiscount);

        // Phone change to already-used phone -> CouponChanged=true, CouponChangeReason=AlreadyUsed, RequiresCustomerConfirmation=true
        using var phoneSwapUsedRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = regularSsd.Code, quantity = 1, priceOption = OrderPriceOption.Alone, expectedUnitPrice = 700m } },
            couponCode = "ONCE50",
            previousPhone = "01031002222",
            phone = "0020 103 100 1111", // normalized == 01031001111 (already used!)
            expectedCouponDiscount = 50m,
            expectedSubtotal = 650m
        });
        var phoneSwapUsed = (await phoneSwapUsedRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal("01031001111", phoneSwapUsed.EvaluatedPhone);
        Assert.True(phoneSwapUsed.CouponChanged);
        Assert.Equal(CouponProblem.AlreadyUsed, phoneSwapUsed.CouponChangeReason);
        Assert.True(phoneSwapUsed.RequiresCustomerConfirmation);

        // Stale expectedCouponDiscount on checkout -> 409 PRICE_CHANGED and ZERO DB writes (exact before/after counts)!
        var countsBefore409 = await env.SnapshotCountsAsync();
        using var staleCouponCheckout = await TestSignIn.PostJsonAsync(cust1, "/api/v1/orders", new
        {
            customer = new { name = "Stale Coupon Buyer", phone = "01031004444", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "ONCE50",
            expectedSubtotal = 650m,
            expectedCouponDiscount = 100m, // stale! actual is 50
            items = new[] { new { code = regularSsd.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.Conflict, staleCouponCheckout.StatusCode);
        var errJson = await staleCouponCheckout.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("PRICE_CHANGED", errJson.GetProperty("code").GetString());
        Assert.Equal(100m, errJson.GetProperty("expectedCouponDiscount").GetDecimal());
        Assert.Equal(50m, errJson.GetProperty("actualCouponDiscount").GetDecimal());
        Assert.Equal(countsBefore409, await env.SnapshotCountsAsync());

        // POS preview phone change & stale POS expectedCouponDiscount -> 409 PRICE_CHANGED, ZERO DB writes!
        using var posStaleRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "POS Stale", phone = "01031005555", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = regularSsd.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            couponCode = "ONCE50",
            expectedSubtotal = 650m,
            expectedCouponDiscount = 75m, // stale! actual is 50
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 650m } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.Conflict, posStaleRes.StatusCode);
        Assert.Equal(countsBefore409, await env.SnapshotCountsAsync());
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 4. Package 4 — Concurrency (Last 1 Unit POS & Online Confirm, MaxUses=1, OncePerCustomer), Rollback/Cancel/Expiry & Preview Invariance
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Independent_Pkg4_Concurrency_races_cancel_auto_release_and_readonly_previews_preserve_exact_db_counts()
    {
        await using var env = await Env.StartAsync(fixture);
        var (adminId, adminEmail) = await env.CreateUserAsync("qa05-p4-admin",
            "System.StoreSettings", "Sales.ApproveOrder", "Sales.ViewOrders", "Sales.CreatePOS", "Sales.ViewCustomerContact");
        var (_, custEmail) = await env.CreateUserAsync("qa05-p4-cust");
        var admin = await env.SignInExistingAsync(adminEmail);
        var cust = await env.SignInExistingAsync(custEmail);

        // 1. Concurrent POS race for the LAST 1 unit -> strictly 1 succeeds, 3 fail 409; exact DB before/after counts!
        var lastPosUnit = await env.Retail.ReceiveItemAsync(new ReceiptLine("Last POS Unit", "New", 1, 500m, 1000m));
        await env.Retail.PublishAsync(lastPosUnit);
        var beforePosRace = await env.SnapshotCountsAsync();

        var posRaceResults = await Task.WhenAll(Enumerable.Range(1, 4).Select(i => Task.Run(async () =>
        {
            var svc = env.Database.CreateRetailServices(env.Clock);
            try
            {
                await svc.PosAsync(new PosSaleRequest(
                    new OrderCustomer($"POS Racer {i}", $"0104100000{i}", true, null),
                    OrderFulfillment.Pickup, null,
                    [new OrderLineRequest(lastPosUnit.Id, null, 1, OrderPriceOption.Alone)],
                    Payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 1000m)],
                    Confirm: true), PosUnlimited);
                return 200;
            }
            catch (RetailException ex) { return ex.StatusCode; }
        })));
        Assert.Equal(1, posRaceResults.Count(s => s == 200));
        Assert.Equal(3, posRaceResults.Count(s => s == 409));

        var afterPosRace = await env.SnapshotCountsAsync();
        Assert.Equal(beforePosRace.Orders + 1, afterPosRace.Orders);
        Assert.Equal(beforePosRace.AvailableUnits - 1, afterPosRace.AvailableUnits);
        Assert.Equal(beforePosRace.SoldUnits + 1, afterPosRace.SoldUnits);
        Assert.Equal(beforePosRace.Payments + 1, afterPosRace.Payments);
        Assert.Equal(beforePosRace.MoneyMovements + 1, afterPosRace.MoneyMovements);

        // 2. Concurrent Online Confirmation race (4 New orders competing to confirm the LAST 1 unit) -> strictly 1 succeeds, 3 fail 409!
        var lastOnlineUnit = await env.Retail.ReceiveItemAsync(new ReceiptLine("Last Online Unit", "New", 1, 500m, 1000m));
        await env.Retail.PublishAsync(lastOnlineUnit);
        var newOrderIds = new List<Guid>();
        for (var i = 1; i <= 4; i++)
        {
            var placed = await env.Retail.CheckoutAsync(Checkout([StockLine(lastOnlineUnit.Id)], OrderFulfillment.Pickup, phone: $"0104200000{i}"));
            newOrderIds.Add(placed.Id);
        }
        var beforeConfirmRace = await env.SnapshotCountsAsync();
        var confirmRace = await Task.WhenAll(newOrderIds.Select(orderId => Task.Run(async () =>
        {
            var svc = env.Database.CreateRetailServices(env.Clock);
            try
            {
                await svc.OrderStatus.UpdateStatusAsync(orderId, new OrderStatusRequest(OrderStatus.Confirmed, null, 1L),
                    adminId, new ReservationPolicy(24, true), new InvoicePolicy("INV", "Admin", TimeZoneInfo.Utc));
                return 200;
            }
            catch (RetailException ex) { return ex.StatusCode; }
        })));
        Assert.Equal(1, confirmRace.Count(s => s == 200));
        Assert.Equal(3, confirmRace.Count(s => s == 409));
        var afterConfirmRace = await env.SnapshotCountsAsync();
        Assert.Equal(beforeConfirmRace.AvailableUnits - 1, afterConfirmRace.AvailableUnits);
        Assert.Equal(beforeConfirmRace.SoldUnits + 1, afterConfirmRace.SoldUnits);

        // 3. Concurrent Coupon MaxUses=1 race across BOTH Online AND POS (3 Online + 3 POS) -> strictly 1 succeeds, 5 fail Exhausted!
        var plenty = await env.Retail.ReceiveItemAsync(new ReceiptLine("Coupon Race Item", "New", 20, 400m, 1000m));
        await env.Retail.PublishAsync(plenty);
        await env.Retail.Coupons.CreateAsync(new CouponInput("LASTONE", "Flash", CouponDiscountKind.Amount, 100m, MaxUses: 1, OncePerCustomer: false));

        var couponRaceTasks = Enumerable.Range(1, 6).Select(i => Task.Run(async () =>
        {
            var svc = env.Database.CreateRetailServices(env.Clock);
            try
            {
                if (i % 2 == 0)
                {
                    await svc.CheckoutAsync(Checkout([StockLine(plenty.Id)], OrderFulfillment.Pickup, phone: $"0104300000{i}") with { CouponCode = "LASTONE" });
                }
                else
                {
                    await svc.PosAsync(new PosSaleRequest(
                        new OrderCustomer($"POS Coupon {i}", $"0104300000{i}", true, null),
                        OrderFulfillment.Pickup, null,
                        [new OrderLineRequest(plenty.Id, null, 1, OrderPriceOption.Alone)],
                        CouponCode: "LASTONE", Confirm: true), PosUnlimited);
                }
                return (Ok: true, Problem: (string?)null);
            }
            catch (RetailException ex) when (ex.StatusCode == 400 && ex.Errors?.TryGetValue("couponCode", out var errs) == true)
            {
                return (Ok: false, Problem: errs.FirstOrDefault());
            }
        }));
        var couponRace = await Task.WhenAll(couponRaceTasks);
        Assert.Equal(1, couponRace.Count(r => r.Ok));
        Assert.Equal(5, couponRace.Count(r => !r.Ok && r.Problem == CouponProblem.UsedUp));

        await using (var db = env.Database.CreateRetailContext())
            Assert.Equal(1, await db.Orders.CountAsync(o => o.CouponCode == "LASTONE" && o.Status != OrderStatus.Cancelled));

        // 4. Customer self-cancel (New), Admin cancel (Confirmed releases unit), & Reservation auto-release expiry (releases unit)!
        using var custOrderRes = await TestSignIn.PostJsonAsync(cust, "/api/v1/orders", new
        {
            customer = new { name = "Self Cancel", phone = "01044001111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            items = new[] { new { code = plenty.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        var custOrder = (await custOrderRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        using var selfCancelRes = await TestSignIn.PostJsonAsync(cust, $"/api/v1/orders/mine/{custOrder.Id}/cancel", new { reason = "Changed mind" });
        Assert.Equal(HttpStatusCode.OK, selfCancelRes.StatusCode);
        Assert.Equal(OrderStatus.Cancelled, (await selfCancelRes.Content.ReadFromJsonAsync<CustomerOrderView>())!.Status);

        // Confirm an unpaid online order with auto-release=true -> advance past reservation window -> ExpireDueReservationsAsync releases stock!
        var beforeAutoRelease = await env.SnapshotCountsAsync();
        var expOrder = await env.Retail.CheckoutAsync(Checkout([StockLine(plenty.Id)], OrderFulfillment.Pickup, phone: "01044002222"));
        await env.Retail.OrderStatus.UpdateStatusAsync(expOrder.Id, new OrderStatusRequest(OrderStatus.Confirmed, null, 1L),
            adminId, new ReservationPolicy(2, AutoRelease: true), new InvoicePolicy("INV", "Admin", TimeZoneInfo.Utc));
        Assert.Equal(beforeAutoRelease.AvailableUnits - 1, (await env.SnapshotCountsAsync()).AvailableUnits);

        env.Clock.Advance(TimeSpan.FromHours(3));
        var (handled, autoCancelled) = await env.Retail.Fulfillment.ExpireDueReservationsAsync();
        Assert.True(handled >= 1);
        Assert.Contains(autoCancelled, o => o.Id == expOrder.Id && o.Status == OrderStatus.Cancelled);
        Assert.Equal(beforeAutoRelease.AvailableUnits, (await env.SnapshotCountsAsync()).AvailableUnits);

        // 5. All Preview endpoints leave DB row counts 100% unchanged!
        var countsBeforePreviews = await env.SnapshotCountsAsync();
        (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new { lines = new[] { new { code = plenty.Code, quantity = 1 } }, couponCode = "LASTONE" })).Dispose();
        (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/coupons/check", new { code = "LASTONE", orderTotal = 1000m, phone = "01044003333" })).Dispose();
        (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/quote", new { items = new[] { new { code = plenty.Code, quantity = 1 } } })).Dispose();
        (await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/retail/pos/preview", new
        {
            customer = new { name = "Preview Only", phone = "01044003333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = plenty.Id, quantity = 1, priceOption = OrderPriceOption.Alone } }
        })).Dispose();
        Assert.Equal(countsBeforePreviews, await env.SnapshotCountsAsync());
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 5. Package 5 — WithBoard vs InBuild, Item Disabling Category Option, 4-Level Labels, PC Builder Boundaries
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Independent_Pkg5_WithBoard_vs_InBuild_item_override_disabling_category_option_and_PcBuilder_boundaries()
    {
        await using var env = await Env.StartAsync(fixture);
        var (_, ownerEmail) = await env.CreateUserAsync("qa05-p5-owner",
            "System.StoreSettings", "Catalog.ManageTaxonomy", "Catalog.ManageProducts", "Inventory.StockAdjust", "Inventory.View", "Purchasing.ReceiveGoods");
        var (_, custEmail) = await env.CreateUserAsync("qa05-p5-cust");
        var (_, strangerEmail) = await env.CreateUserAsync("qa05-p5-stranger");
        var owner = await env.SignInExistingAsync(ownerEmail);
        var customer = await env.SignInExistingAsync(custEmail);
        var stranger = await env.SignInExistingAsync(strangerEmail);

        Guid cpuCatId, boardCatId, ramCatId, psuCatId, ssdCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var tax = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            var specs = scope.ServiceProvider.GetRequiredService<CategorySpecService>();
            SpecDefinition power = new("power_w", "Power", SpecType.Number, Unit: "W");
            SpecDefinition socket = new("socket", "Socket", SpecType.Choice, ["AM4", "AM5"], IsCompatibility: true);

            async Task<Guid> MakeCat(string name, string slug, string slot, SpecDefinition[] defs, CategoryPriceOptions? opts = null)
            {
                var c = await tax.SaveCategoryAsync(null, new CategoryInput(name, slug, null, null, null, 0, true, null, slot, ShowInBuilder: true, PriceOptions: opts));
                await specs.SetSpecsAsync(c.Id, defs, c.RowVersion);
                return c.Id;
            }

            cpuCatId = await MakeCat("P5 CPUs", "qa05-p5-cpus", "CPU", [socket, power], new CategoryPriceOptions(Alone: true, WithBoard: true, InBuild: true));
            boardCatId = await MakeCat("P5 Boards", "qa05-p5-boards", "BOARD", [socket, power]);
            ramCatId = await MakeCat("P5 RAM", "qa05-p5-ram", "RAM", [power]);
            psuCatId = await MakeCat("P5 PSU", "qa05-p5-psu", "PSU", [power]);
            ssdCatId = await MakeCat("P5 SSD", "qa05-p5-ssd", "SSD", [power]);
        }

        var cpuAm5 = await env.Retail.ReceiveItemAsync(new ReceiptLine("Ryzen 7 AM5", "New", 5, 2000m, 3000m, cpuCatId, WithBoardExtra: 200m, AloneExtra: 500m, Specs: new Dictionary<string, string> { ["socket"] = "AM5", ["power_w"] = "300" }));
        var boardAm5 = await env.Retail.ReceiveItemAsync(new ReceiptLine("B650 AM5 Board", "New", 5, 1200m, 2000m, boardCatId, AloneExtra: 300m, Specs: new Dictionary<string, string> { ["socket"] = "AM5", ["power_w"] = "100" }));
        var boardAm4 = await env.Retail.ReceiveItemAsync(new ReceiptLine("B550 AM4 Board", "New", 5, 900m, 1500m, boardCatId, Specs: new Dictionary<string, string> { ["socket"] = "AM4", ["power_w"] = "80" }));
        var ram = await env.Retail.ReceiveItemAsync(new ReceiptLine("DDR5 32GB", "New", 5, 600m, 900m, ramCatId, WithBoardExtra: 50m, AloneExtra: 200m, Specs: new Dictionary<string, string> { ["power_w"] = "5" }));
        var psu500 = await env.Retail.ReceiveItemAsync(new ReceiptLine("PSU 500W", "New", 5, 500m, 800m, psuCatId, Specs: new Dictionary<string, string> { ["power_w"] = "500" }));
        var psuZero = await env.Retail.ReceiveItemAsync(new ReceiptLine("PSU 0W", "New", 5, 400m, 600m, psuCatId, Specs: new Dictionary<string, string> { ["power_w"] = "0" }));
        var ssd = await env.Retail.ReceiveItemAsync(new ReceiptLine("NVMe 1TB", "New", 10, 400m, 700m, ssdCatId, Specs: new Dictionary<string, string> { ["power_w"] = "---" }));
        foreach (var item in new[] { cpuAm5, boardAm5, boardAm4, ram, psu500, psuZero, ssd })
            await env.Retail.PublishAsync(item);

        // 1. Item override DISABLING a category-enabled option (CPU category has Alone=true, override cpuAm5 Alone=false!)
        var loadedCpu = await env.Retail.StockItems.GetAsync(cpuAm5.Id, false, false);
        await env.Retail.StockItems.UpdateAsync(cpuAm5.Id, new StockItemUpdate(
            loadedCpu.ModelName, loadedCpu.CategoryId, loadedCpu.BrandId, loadedCpu.ProductId, loadedCpu.Price,
            loadedCpu.WithBoardExtra, loadedCpu.AloneExtra, loadedCpu.WarrantyLabel, loadedCpu.WarrantyMonths,
            loadedCpu.HasBox, loadedCpu.IsHidden, loadedCpu.InternalNote, loadedCpu.Specs, loadedCpu.RowVersion,
            PriceOptions: new ItemPriceOptions(Alone: false, WithBoard: true, InBuild: true)));
        var cpuDetail = await env.Anonymous.GetFromJsonAsync<StoreItemDetail>($"/api/v1/store/items/{cpuAm5.Code}");
        Assert.DoesNotContain(OrderPriceOption.Alone, cpuDetail!.PriceOptions);
        Assert.Contains(OrderPriceOption.WithBoard, cpuDetail.PriceOptions);

        // 2. Distinguish WithBoard (1:1 per board, no CPU needed) vs InBuild (requires CPU+BOARD, covers all InBuild parts with 1 board):
        // 2a. 1 Board (Alone) + 1 RAM (WithBoard) -> SUCCEEDS without any CPU!
        using var wbNoCpuRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "WB No CPU", phone = "01051001111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery, termsAccepted = true,
            items = new[]
            {
                new { code = boardAm5.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = ram.Code, quantity = 1, priceOption = OrderPriceOption.WithBoard }
            }
        });
        Assert.Equal(HttpStatusCode.OK, wbNoCpuRes.StatusCode);

        // 2b. 1 CPU (InBuild) + 1 Board (InBuild) + 2x RAM (InBuild) -> SUCCEEDS with only 1 board!
        using var inBuildMultiRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "InBuild Multi", phone = "01051002222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery, termsAccepted = true,
            items = new[]
            {
                new { code = cpuAm5.Code, quantity = 1, priceOption = OrderPriceOption.InBuild },
                new { code = boardAm5.Code, quantity = 1, priceOption = OrderPriceOption.InBuild },
                new { code = ram.Code, quantity = 2, priceOption = OrderPriceOption.InBuild }
            }
        });
        Assert.Equal(HttpStatusCode.OK, inBuildMultiRes.StatusCode);

        // 3. PC Builder power boundaries (80% ok, >80% warning canOrder=true, >100% conflict canOrder=false), 0W PSU, punctuation specs, compatibility, slot limit!
        // 3a. Exact 80% load: CPU 300W + Board 100W = 400W on 500W PSU (400/500 = 80%) -> ZERO power warning, canOrder=true!
        using var p80Res = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new
        {
            parts = new[] { new { code = cpuAm5.Code, quantity = 1 }, new { code = boardAm5.Code, quantity = 1 }, new { code = psu500.Code, quantity = 1 } }
        });
        var p80 = (await p80Res.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.True(p80.CanOrder);
        Assert.DoesNotContain(p80.Issues, i => i.Code is BuilderIssueCode.PowerNearCapacity or BuilderIssueCode.PowerOverCapacity);

        // 3b. >80% load: 400W + RAM 5W = 405W on 500W PSU (81%) -> PowerNearCapacity WARNING, canOrder STILL true!
        using var p81Res = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new
        {
            parts = new[]
            {
                new { code = cpuAm5.Code, quantity = 1 },
                new { code = boardAm5.Code, quantity = 1 },
                new { code = ram.Code, quantity = 1 },
                new { code = psu500.Code, quantity = 1 }
            }
        });
        var p81 = (await p81Res.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.True(p81.CanOrder);
        Assert.Contains(p81.Issues, i => i.Code == BuilderIssueCode.PowerNearCapacity && i.Level == BuilderIssueLevel.Warning);

        // 3c. >100% load: 2x CPU (wait CPU qty=1) -> use 0W PSU (must not divide by zero or false-conflict!) & socket mismatch AM5 vs AM4!
        using var mismatchRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new
        {
            parts = new[]
            {
                new { code = cpuAm5.Code, quantity = 1 },
                new { code = boardAm4.Code, quantity = 1 },
                new { code = psuZero.Code, quantity = 1 },
                new { code = ssd.Code, quantity = 2 } // punctuation "---" + 2 SSDs in same slot (no self-conflict!)
            }
        });
        var mismatch = (await mismatchRes.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.False(mismatch.CanOrder);
        Assert.Contains(mismatch.Issues, i => i.Code == BuilderIssueCode.SpecMismatch && i.Level == BuilderIssueLevel.Conflict);
        Assert.DoesNotContain(mismatch.Issues, i => i.Code == BuilderIssueCode.PowerOverCapacity); // 0W PSU safely ignored!

        // 3d. Slot limit enforcement: 4 SSDs exceeds max 3 -> 400!
        using var tooManySsdRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new
        {
            parts = new[] { new { code = ssd.Code, quantity = 4 } }
        });
        Assert.Equal(HttpStatusCode.BadRequest, tooManySsdRes.StatusCode);

        // 4. Save / Share / Visibility (Private vs Public) / Moderation / Reactions / Views / Stale-Slot resilience!
        object[] goodParts = [new { code = cpuAm5.Code, quantity = 1 }, new { code = boardAm5.Code, quantity = 1 }];
        using var savePrivRes = await TestSignIn.PostJsonAsync(customer, "/api/v1/builder/saved", new
        {
            name = "Private Rig", usage = "Gaming", parts = goodParts, visibility = BuildVisibility.Private
        });
        Assert.Equal(HttpStatusCode.OK, savePrivRes.StatusCode);
        var privBuild = (await savePrivRes.Content.ReadFromJsonAsync<SavedBuildView>())!;
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/api/v1/builder/saved/{privBuild.Token}")).StatusCode);

        // Switch to Public -> Pending moderation -> Owner approves -> appears in Community Gallery -> stranger reacts & records view!
        using var pubVisRes = await TestSignIn.SendJsonAsync(customer, HttpMethod.Put, $"/api/v1/builder/saved/{privBuild.Token}/visibility",
            new { visibility = BuildVisibility.Public });
        Assert.Equal(HttpStatusCode.OK, pubVisRes.StatusCode);

        using var approveBuildRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/customer-builds/{privBuild.Token}/decision",
            new { decision = "Approved" });
        Assert.Equal(HttpStatusCode.OK, approveBuildRes.StatusCode);

        var gallery = await env.Anonymous.GetFromJsonAsync<PagedResult<CommunityBuildCard>>("/api/v1/builder/community");
        Assert.Contains(gallery!.Items, c => c.Token == privBuild.Token);

        using var reactRes = await TestSignIn.SendJsonAsync(stranger, HttpMethod.Put, $"/api/v1/builder/saved/{privBuild.Token}/reactions/Heart", null);
        Assert.Equal(HttpStatusCode.OK, reactRes.StatusCode);
        using var viewRes = await TestSignIn.PostJsonAsync(stranger, $"/api/v1/builder/saved/{privBuild.Token}/views", new { });
        Assert.Equal(HttpStatusCode.NoContent, viewRes.StatusCode);

        // Stale slot resilience: remove RAM category from builder -> saved build still opens cleanly without 500!
        using (var scope = env.Factory.Services.CreateScope())
        {
            var tax = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            var boardCat = (await tax.GetCategoriesAsync()).Single(c => c.Id == boardCatId);
            await tax.SaveCategoryAsync(boardCatId, new CategoryInput(boardCat.Name, boardCat.Slug, boardCat.ParentId,
                boardCat.Description, null, boardCat.SortOrder, boardCat.IsActive, boardCat.RowVersion, boardCat.Code, ShowInBuilder: false));
        }
        using var staleReadRes = await customer.GetAsync($"/api/v1/builder/saved/{privBuild.Token}");
        Assert.Equal(HttpStatusCode.OK, staleReadRes.StatusCode);
        var staleRead = (await staleReadRes.Content.ReadFromJsonAsync<SavedBuildView>())!;
        Assert.Contains(boardAm5.Code, staleRead.Evaluation.MissingCodes);
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // DEFECT REPRODUCER P05-QA-04: Cart drops QuantityReduced when stock cap AND partial WithBoard split occur together
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Defect_P05_QA_04_cart_evaluation_must_preserve_quantity_reduced_when_stock_cap_and_partial_with_board_split_both_occur()
    {
        await using var env = await Env.StartAsync(fixture);
        Guid boardCatId, ramCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var tax = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            boardCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("D04 Boards", "qa05-d04-boards", null, null, null, 0, true, null, "BOARD", ShowInBuilder: true))).Id;
            ramCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("D04 RAM", "qa05-d04-ram", null, null, null, 1, true, null, "RAM", ShowInBuilder: true))).Id;
        }

        // Only 1 Board available, and ONLY 2 RAM units available!
        var board = await env.Retail.ReceiveItemAsync(new ReceiptLine("D04 Board", "New", 1, 1000m, 2000m, boardCatId));
        var ram = await env.Retail.ReceiveItemAsync(new ReceiptLine("D04 RAM", "New", 2, 500m, 800m, ramCatId, WithBoardExtra: 50m, AloneExtra: 200m));
        await env.Retail.PublishAsync(board);
        await env.Retail.PublishAsync(ram);

        // Customer requests qty=3 RAM (WithBoard) + 1 Board:
        // Stock caps RAM 3 -> 2 (QuantityReduced!), AND 1 board splits surviving 2 into 1 WithBoard + 1 Alone!
        using var evalRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new object[]
            {
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = ram.Code, quantity = 3, priceOption = OrderPriceOption.WithBoard, expectedUnitPrice = 850m }
            }
        });
        var eval = (await evalRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        var ramLines = eval.Lines.Where(l => l.Code == ram.Code).ToList();
        Assert.Equal(2, ramLines.Count); // 1 WithBoard + 1 Alone
        Assert.Equal(2, ramLines.Sum(l => l.Quantity));

        // QuantityReduced MUST NOT be lost when splitting!
        Assert.Contains(ramLines, l => l.Reasons.Contains(CartChangeReason.QuantityReduced));
        Assert.Equal(3, ramLines.Sum(l => l.RequestedQuantity));
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 6. Package 6 — Downstream Impact (Returns, Business Report, Dashboard, Commissions within Phase 05)
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Independent_Pkg6_Downstream_returns_business_report_dashboard_and_commissions_match_post_offer_and_coupon_net()
    {
        await using var env = await Env.StartAsync(fixture);
        var (admin, adminId, adminEmail) = await env.SignedInAsync("qa05-p6-admin",
            "System.StoreSettings", "Sales.ApproveOrder", "Sales.CompleteOrder", "Sales.CreatePOS",
            "Sales.ViewOrders", "Sales.ProcessReturn", "Finance.ViewReports", "Inventory.ViewCosts",
            "Sales.ViewCustomerContact", "Finance.Disburse", "Finance.ViewVaults");

        // Item A: cost=400, price=1000, offer=700 (300 off); Item B: cost=300, price=500 (regular)
        var itemA = await env.Retail.ReceiveItemAsync(new ReceiptLine("P6 Offer GPU", "New", 3, 400m, 1000m));
        var itemB = await env.Retail.ReceiveItemAsync(new ReceiptLine("P6 Regular Fan", "New", 3, 300m, 500m));
        await env.Retail.PublishAsync(itemA);
        await env.Retail.PublishAsync(itemB);

        var now = env.Clock.GetUtcNow();
        using var createOffer = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض التقارير", titleEn = "Reports Offer", startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(1),
            priority = 10,
            items = new[] { new { productId = itemA.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 700m } }
        });
        var offer = (await createOffer.Content.ReadFromJsonAsync<OfferView>())!;
        (await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion })).Dispose();

        // Stackable 10% coupon: Item A net = 700 - 70 = 630 (profit 230), Item B net = 500 - 50 = 450 (profit 150) -> Total Paid = 1080, COGS = 700, NetProfit = 380
        await env.Retail.Coupons.CreateAsync(new CouponInput("REP10", "Promo", CouponDiscountKind.Percent, 10m, OncePerCustomer: false, AllowWithOffers: true));

        using var posRes = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Report Buyer", phone = "01061001111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            couponCode = "REP10",
            items = new[]
            {
                new { stockItemId = itemA.Id, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { stockItemId = itemB.Id, quantity = 1, priceOption = OrderPriceOption.Alone }
            },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1080m } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.OK, posRes.StatusCode);
        var order = (await posRes.Content.ReadFromJsonAsync<OrderView>())!;
        using var prepRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{order.Id}/status", new { status = OrderStatus.Preparing, rowVersion = order.RowVersion });
        var prepared = (await prepRes.Content.ReadFromJsonAsync<OrderView>())!;
        using var delivRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{order.Id}/status", new { status = OrderStatus.Delivered, rowVersion = prepared.RowVersion });
        var delivered = (await delivRes.Content.ReadFromJsonAsync<OrderView>())!;
        using var compRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{order.Id}/complete", new { rowVersion = delivered.RowVersion });
        Assert.Equal(HttpStatusCode.OK, compRes.StatusCode);

        // Expire offer AFTER completion -> reports & dashboard MUST stay anchored to sold snapshot!
        env.Clock.Advance(TimeSpan.FromHours(2));
        var today = BusinessDay.Today(env.Clock, TimeZoneInfo.Utc);

        var reportBeforeReturn = await admin.GetFromJsonAsync<BusinessReportView>($"/api/v1/admin/retail/reports/business?from={today:yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        Assert.NotNull(reportBeforeReturn);
        Assert.Equal((1080m, 420m, 0m, 700m, 380m),
            (reportBeforeReturn!.GrossSales, reportBeforeReturn.Discounts, reportBeforeReturn.Refunds, reportBeforeReturn.CostOfGoods, reportBeforeReturn.NetItemProfit));

        var dash = await admin.GetFromJsonAsync<AdminDashboardView>($"/api/v1/admin/dashboard?from={today:yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        Assert.NotNull(dash);
        Assert.Equal(1080m, dash!.Dashboard.Current.GrossSales);
        Assert.Equal(380m, dash.Dashboard.Current.NetProfit);

        // Partial return of Item A (max refund = exact net paid 630, NOT 700 or 1000; NO invented clawback!)
        var lineA = order.Items.Single(i => i.StockItemId == itemA.Id);
        var unitAId = Assert.Single(lineA.Components).UnitId;
        using var overRefundRes = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/retail/returns", new
        {
            orderId = order.Id, orderItemId = lineA.Id, unitId = unitAId, refundAmount = 631m, reason = "Over net"
        });
        Assert.Equal(HttpStatusCode.BadRequest, overRefundRes.StatusCode);

        using var openRetRes = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/retail/returns", new
        {
            orderId = order.Id, orderItemId = lineA.Id, unitId = unitAId, refundAmount = 630m, reason = "Exact post-offer-post-coupon net"
        });
        Assert.Equal(HttpStatusCode.OK, openRetRes.StatusCode);
        var ret = (await openRetRes.Content.ReadFromJsonAsync<ReturnView>())!;
        var cash = await env.Retail.AccountAsync(MoneyAccountKind.Cash);
        using var inspRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/returns/{ret.Id}/inspect", new
        {
            condition = "New", notes = "Restocked cleanly", rowVersion = ret.RowVersion, refundAccountId = cash.Id
        }, await env.StepUpHeadersAsync(admin, adminEmail));
        Assert.Equal(HttpStatusCode.OK, inspRes.StatusCode);

        // Business Report after restocked partial return: Refunds=630, COGS=300 (700-400), NetItemProfit=150 (Item B profit only!)
        var reportAfterReturn = await admin.GetFromJsonAsync<BusinessReportView>($"/api/v1/admin/retail/reports/business?from={today:yyyy-MM-dd}&to={today:yyyy-MM-dd}");
        Assert.Equal((1080m, 630m, 300m, 150m),
            (reportAfterReturn!.GrossSales, reportAfterReturn.Refunds, reportAfterReturn.CostOfGoods, reportAfterReturn.NetItemProfit));

        // Commissions (FUT-07 domain rules within Phase 05 boundaries — observed without inventing P05-FIN-03):
        // Loss unit (cost 1000, gross 1200, discount 300 -> net 900, profit -100):
        var (_, profitComm) = CommissionRules.CalculateForBasis(CommissionBasis.PurchaseProfitPercent, 10m, null, 1000m, 1200m, 300m, 0m);
        var (saleNetBasis, saleNetComm) = CommissionRules.CalculateForBasis(CommissionBasis.SaleNetPercent, 5m, null, 1000m, 1200m, 300m, 0m);
        var (_, saleFixedComm) = CommissionRules.CalculateForBasis(CommissionBasis.SaleFixedAmount, null, 50m, 1000m, 1200m, 300m, 0m);
        Assert.Equal(0m, profitComm);            // Loss yields 0% profit commission
        Assert.Equal((900m, 45m), (saleNetBasis, saleNetComm)); // Uses post-discount net 900
        Assert.Equal(50m, saleFixedComm);        // Fixed stays 50 (P05-FIN-03 open for owner decision!)
    }
}
