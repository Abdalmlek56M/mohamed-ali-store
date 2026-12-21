using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 06 Package 1: Online checkout from preview (/store/cart/evaluate, /storefront/checkout-quote)
/// to order creation (/orders) and retry idempotency, guest/signed-in rules, phone/email/address validation,
/// pickup toggle parity, blacklist flagging, and Phase 05 pricing/offer/coupon/bundle parity.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase06Package1OnlineCheckoutTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private sealed class Env(OwnerBootstrapDatabase database, IdentityLoginApiFactory factory, MutableTimeProvider clock) : IAsyncDisposable
    {
        private readonly List<HttpClient> _clients = [];
        public OwnerBootstrapDatabase Database { get; } = database;
        public IdentityLoginApiFactory Factory { get; } = factory;
        public MutableTimeProvider Clock { get; } = clock;
        public RetailTestServices Retail { get; } = database.CreateRetailServices(clock);
        public Guid AdminId { get; private set; }
        public HttpClient Admin { get; private set; } = null!;

        public static async Task<Env> StartAsync(OwnerBootstrapPostgreSqlFixture fixture)
        {
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 12, 0, 0, TimeSpan.Zero));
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
            AdminId = await AdminApiFactory.StaffAsync(Database, "p06-p1-admin@example.test",
                "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.ViewCustomerContact",
                "Inventory.ViewCosts");
            Admin = await AdminApiFactory.SignedInAsync(Factory, "p06-p1-admin@example.test");
            _clients.Add(Admin);

            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط والأحكام", "Terms and Conditions", "نص الشروط", "Terms body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, AdminId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.StoreInfo with { Email = "orders@mohamedalistore.test" }, current.RowVersion, AdminId);
        }

        public HttpClient NewAnonymousClient()
        {
            var client = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(client);
            return client;
        }

        public async Task<HttpClient> NewCustomerClientAsync(string email)
        {
            var client = await AdminApiFactory.SignedInAsync(Factory, email);
            _clients.Add(client);
            return client;
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    private static object DeliveryPayload(string itemCode, int qty = 1, string phone = "+20 (100) 123-4567",
        string? email = "buyer@example.test", string? couponCode = null, decimal? expectedSubtotal = null,
        decimal? expectedCouponDiscount = null, string? idempotencyKey = null, string fulfillment = OrderFulfillment.Delivery,
        string governorate = "C", string paymentMethod = OrderPaymentMethod.CashOnDelivery,
        bool phoneHasWhatsApp = true, string? whatsAppNumber = null, string? priceOption = null) => new
    {
        customer = new { name = "Ahmed Hassan", phone, phoneHasWhatsApp, email, whatsAppNumber },
        fulfillmentMethod = fulfillment,
        address = fulfillment == OrderFulfillment.Delivery
            ? new { governorate, area = "Nasr City", street = "Abbas El Akkad St.", building = "Bldg 4", landmark = "Near Mall" }
            : null,
        paymentMethod,
        items = new[] { new { code = itemCode, quantity = qty, priceOption } },
        termsAccepted = true,
        couponCode,
        expectedSubtotal,
        expectedCouponDiscount,
        idempotencyKey
    };

    [Fact]
    public async Task P06_BUG_01_checkout_idempotency_body_and_header_prevent_duplicate_orders_coupons_and_emails_under_concurrent_and_sequential_retries()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("RTX 4070 Idempotent", 5, 2000m);
        await env.Retail.Coupons.CreateAsync(new CouponInput(
            "ONCE100", "P06 Test", CouponDiscountKind.Amount, 100m,
            MaxUses: 1, OncePerCustomer: true, IsActive: true, AllowWithOffers: true));

        var session1 = env.NewAnonymousClient();
        var session2 = env.NewAnonymousClient();
        const string bodyKey = "p06-order-race-key-001";
        var payload = DeliveryPayload(item.Code, qty: 1, phone: "01001234567", email: "race-buyer@example.test",
            couponCode: "ONCE100", expectedSubtotal: 1900m, expectedCouponDiscount: 100m, idempotencyKey: bodyKey);

        // Two separate concurrent HTTP sessions submitting the exact same checkout key
        var task1 = TestSignIn.PostJsonAsync(session1, "/api/v1/orders", payload);
        var task2 = TestSignIn.PostJsonAsync(session2, "/api/v1/orders", payload);
        var responses = await Task.WhenAll(task1, task2);

        using var r1 = responses[0];
        using var r2 = responses[1];
        Assert.Equal(HttpStatusCode.OK, r1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, r2.StatusCode);
        var o1 = (await r1.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        var o2 = (await r2.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(o1.Id, o2.Id);
        Assert.Equal(o1.Reference, o2.Reference);
        Assert.Equal(o1.TrackingToken, o2.TrackingToken);
        Assert.Equal(1900m, o1.Subtotal);
        Assert.Equal(100m, o1.CouponDiscount);

        // Sequential retry after simulated dropped response must return the same order (NOT coupon AlreadyUsed!)
        using var retry = await TestSignIn.PostJsonAsync(session1, "/api/v1/orders", payload);
        Assert.Equal(HttpStatusCode.OK, retry.StatusCode);
        var o3 = (await retry.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(o1.Id, o3.Id);
        Assert.Equal(o1.Reference, o3.Reference);

        // DB must have exactly 1 order, and outbox must send exactly 1 customer email + 1 admin alert
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
            Assert.Equal(1, await db.Orders.CountAsync());

        await TestSignIn.DeliverOutboxAsync(env.Factory.Services);
        var mailbox = env.Factory.Services.GetRequiredService<InMemoryTestEmailProvider>();
        Assert.Single(mailbox.OrderUpdates, m => m.Reference == o1.Reference && m.Stage == OrderEmailMessage.Received);
        Assert.Single(mailbox.AdminOrderAlerts, m => m.Reference == o1.Reference);

        // Reusing the same idempotency key with a different payload must return 409 IDEMPOTENCY_KEY_CONFLICT without leaking order details
        var mutatedPayload = DeliveryPayload(item.Code, qty: 2, phone: "01001234567", email: "race-buyer@example.test", idempotencyKey: bodyKey);
        using var conflict = await TestSignIn.PostJsonAsync(session2, "/api/v1/orders", mutatedPayload);
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        var conflictJson = await conflict.Content.ReadAsStringAsync();
        using (var doc = JsonDocument.Parse(conflictJson))
            Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", doc.RootElement.GetProperty("code").GetString());
        Assert.DoesNotContain(o1.Reference, conflictJson, StringComparison.Ordinal);
        Assert.DoesNotContain(o1.TrackingToken, conflictJson, StringComparison.Ordinal);

        // Signed-in customer trying to replay a guest's idempotency key (even with identical body) gets 409 IDEMPOTENCY_KEY_CONFLICT
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "attacker@example.test", verified: true, active: true, roleCode: "customer");
        var otherUser = await env.NewCustomerClientAsync("attacker@example.test");
        using var crossAccount = await TestSignIn.PostJsonAsync(otherUser, "/api/v1/orders", payload);
        Assert.Equal(HttpStatusCode.Conflict, crossAccount.StatusCode);
        using (var doc = JsonDocument.Parse(await crossAccount.Content.ReadAsStringAsync()))
            Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", doc.RootElement.GetProperty("code").GetString());

        // Idempotency-Key HTTP header also works when body omits idempotencyKey
        var headerPayload = DeliveryPayload(item.Code, qty: 1, phone: "01005554444", email: "header-buyer@example.test");
        using var h1 = await TestSignIn.PostJsonAsync(session1, "/api/v1/orders", headerPayload,
            new Dictionary<string, string> { ["Idempotency-Key"] = "p06-header-key-002" });
        using var h2 = await TestSignIn.PostJsonAsync(session2, "/api/v1/orders", headerPayload,
            new Dictionary<string, string> { ["Idempotency-Key"] = "p06-header-key-002" });
        Assert.Equal(HttpStatusCode.OK, h1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, h2.StatusCode);
        var ho1 = (await h1.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        var ho2 = (await h2.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(ho1.Id, ho2.Id);

        // Mismatched body key and Idempotency-Key header returns 400
        var mismatchPayload = DeliveryPayload(item.Code, qty: 1, phone: "01005554444", idempotencyKey: "body-key-a");
        using var mismatch = await TestSignIn.PostJsonAsync(session1, "/api/v1/orders", mismatchPayload,
            new Dictionary<string, string> { ["Idempotency-Key"] = "header-key-b" });
        Assert.Equal(HttpStatusCode.BadRequest, mismatch.StatusCode);
    }

    [Fact]
    public async Task P06_BUG_02_and_03_disabled_pickup_rejected_consistently_and_invalid_fulfillment_or_governorate_keeps_exact_error()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("Pickup Toggle GPU", 3, 1500m);

        using (var scope = env.Factory.Services.CreateScope())
        {
            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Shipping with { PickupEnabled = false }, current.RowVersion, env.AdminId);
        }

        var guest = env.NewAnonymousClient();

        // P06-BUG-02: /store/cart/evaluate must reject Pickup when PickupEnabled == false (matching /checkout-quote and /orders)
        using var evalPickup = await TestSignIn.PostJsonAsync(guest, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = item.Code, quantity = 1 } },
            fulfillmentMethod = OrderFulfillment.Pickup
        });
        Assert.Equal(HttpStatusCode.BadRequest, evalPickup.StatusCode);
        Assert.Contains("Pickup from the store is not available.", await evalPickup.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        using var quotePickup = await guest.GetAsync("/api/v1/storefront/checkout-quote?pickup=true&subtotal=1500");
        Assert.Equal(HttpStatusCode.BadRequest, quotePickup.StatusCode);

        using var orderPickup = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(item.Code, fulfillment: OrderFulfillment.Pickup));
        Assert.Equal(HttpStatusCode.BadRequest, orderPickup.StatusCode);
        Assert.Contains("Pickup from the store is not available.", await orderPickup.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        // P06-BUG-03: Invalid fulfillment while pickup disabled must report invalid fulfillment (NOT pickup disabled)
        using var invalidFulfillment = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(item.Code, fulfillment: "Drone"));
        Assert.Equal(HttpStatusCode.BadRequest, invalidFulfillment.StatusCode);
        Assert.Contains("Fulfillment must be Delivery or Pickup.", await invalidFulfillment.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        // P06-BUG-03: Unknown governorate on /orders must match /store/cart/evaluate's message
        using var invalidGov = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(item.Code, fulfillment: OrderFulfillment.Delivery, governorate: "ZZ"));
        Assert.Equal(HttpStatusCode.BadRequest, invalidGov.StatusCode);
        Assert.Contains("Choose the governorate for delivery.", await invalidGov.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task P06_BUG_04_email_validation_phone_normalization_guest_without_email_and_signed_in_profile_isolation()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("Email & Phone GPU", 4, 1000m);
        var guest = env.NewAnonymousClient();

        // P06-BUG-04: Malformed emails that would later break MailAddress in SMTP must be rejected with 400
        foreach (var badEmail in new[] { "bad@@example.com", "user@nodot", "user@.com", "user@domain.", "user@a..b.com", "user\u0007@example.com", "\"Bob\" <a@b.com>" })
            Assert.Equal(400, Assert.Throws<RetailException>(() => OrderRules.Email(badEmail)).StatusCode);
        foreach (var badEmail in new[] { "bad@@example.com", "user@nodot" })
        {
            using var resp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", DeliveryPayload(item.Code, email: badEmail));
            Assert.True(resp.StatusCode == HttpStatusCode.BadRequest, $"Expected 400 for malformed email '{badEmail}', got {(int)resp.StatusCode}.");
        }

        // Arabic-Indic phone digits rejected
        using var arabicDigits = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", DeliveryPayload(item.Code, phone: "٠١٠٠١٢٣٤٥٦٧", email: null));
        Assert.Equal(HttpStatusCode.BadRequest, arabicDigits.StatusCode);

        // Guest checkout WITHOUT account and WITHOUT email succeeds; phone & WhatsApp normalized; no stock reserved
        using var guestOk = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(item.Code, phone: "+20 (100) 987-6543", email: null, phoneHasWhatsApp: false, whatsAppNumber: "0020 111 222 3333"));
        Assert.Equal(HttpStatusCode.OK, guestOk.StatusCode);
        var guestOrder = (await guestOk.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal("01009876543", guestOrder.PhoneNumber);
        Assert.Null(guestOrder.CustomerEmail);
        Assert.Equal(OrderStatus.New, guestOrder.Status);

        var adminDetail = await env.Retail.Orders.GetAdminOrderDetailAsync(guestOrder.Id, false);
        Assert.Null(adminDetail.Order.UserAccountId);
        Assert.Equal("01112223333", adminDetail.Order.WhatsAppNumber);
        Assert.Equal(4, (await env.Retail.StockItems.GetAsync(item.Id, true, true)).AvailableCount);

        // When phoneHasWhatsApp == true, separate WhatsApp number is cleared
        using var waClearedResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(item.Code, phone: "0020 0101 234 5678", email: null, phoneHasWhatsApp: true, whatsAppNumber: "01119998888"));
        Assert.Equal(HttpStatusCode.OK, waClearedResp.StatusCode);
        var waCleared = (await waClearedResp.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        var waDetail = await env.Retail.Orders.GetAdminOrderDetailAsync(waCleared.Id, false);
        Assert.Equal("01012345678", waDetail.Order.PhoneNumber);
        Assert.Null(waDetail.Order.WhatsAppNumber);

        // Outbox: 0 customer emails for guest orders with null email, 2 admin alerts sent
        await TestSignIn.DeliverOutboxAsync(env.Factory.Services);
        var mailbox = env.Factory.Services.GetRequiredService<InMemoryTestEmailProvider>();
        Assert.Empty(mailbox.OrderUpdates);
        Assert.Equal(2, mailbox.AdminOrderAlerts.Count);

        // Disable GuestCheckoutEnabled -> guest gets 401; signed-in customer succeeds without overwriting their Identity profile
        using (var scope = env.Factory.Services.CreateScope())
        {
            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = false }, current.RowVersion, env.AdminId);
        }
        using var guestBlocked = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", DeliveryPayload(item.Code, email: null));
        Assert.Equal(HttpStatusCode.Unauthorized, guestBlocked.StatusCode);

        var custId = await EmailCodeSignInTests.CreateAccountAsync(env.Database, "signed-cust@example.test", verified: true, active: true, roleCode: "customer");
        var custClient = await env.NewCustomerClientAsync("signed-cust@example.test");
        string? originalProfileName;
        await using (var idb = await env.Factory.Services.GetRequiredService<IDbContextFactory<IdentityDbContext>>().CreateDbContextAsync())
            originalProfileName = (await idb.UserAccounts.Include(u => u.Person).AsNoTracking().SingleAsync(u => u.Id == custId)).Person.FullName;

        using var signedResp = await TestSignIn.PostJsonAsync(custClient, "/api/v1/orders",
            DeliveryPayload(item.Code, phone: "01022223333", email: "order-only@example.test"));
        Assert.Equal(HttpStatusCode.OK, signedResp.StatusCode);
        var signedOrder = (await signedResp.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        var signedDetail = await env.Retail.Orders.GetAdminOrderDetailAsync(signedOrder.Id, false);
        Assert.Equal(custId, signedDetail.Order.UserAccountId);
        Assert.Equal("order-only@example.test", signedDetail.Order.CustomerEmail);

        // Customer Identity profile must remain untouched by order snapshot
        await using (var idb = await env.Factory.Services.GetRequiredService<IDbContextFactory<IdentityDbContext>>().CreateDbContextAsync())
        {
            var reloaded = await idb.UserAccounts.Include(u => u.Person).AsNoTracking().SingleAsync(u => u.Id == custId);
            Assert.Equal(originalProfileName, reloaded.Person.FullName);
            Assert.Equal("signed-cust@example.test", reloaded.Email);
        }
    }

    [Fact]
    public async Task P06_BUG_05_address_only_blacklist_flags_existing_new_orders_matching_normalized_address()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("Blacklist Address GPU", 3, 1200m);
        var guest = env.NewAnonymousClient();

        using var createdResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(item.Code, phone: "01099990001", email: null));
        Assert.Equal(HttpStatusCode.OK, createdResp.StatusCode);
        var existingOrder = (await createdResp.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.False((await env.Retail.Orders.GetAdminOrderDetailAsync(existingOrder.Id, false)).Order.IsBlacklisted);

        // Add address-only blacklist entry with different casing/spacing/punctuation
        using var blResp = await TestSignIn.PostJsonAsync(env.Admin, "/api/v1/admin/retail/blacklist", new
        {
            address = new { governorate = "c", area = "nasr  city", street = "abbas el akkad st", building = "BLDG-4" },
            reason = "Repeated refusal at this delivery address"
        });
        Assert.Equal(HttpStatusCode.OK, blResp.StatusCode);

        // Existing New order at the same normalized address must now be flagged IsBlacklisted == true
        var flaggedDetail = await env.Retail.Orders.GetAdminOrderDetailAsync(existingOrder.Id, false);
        Assert.True(flaggedDetail.Order.IsBlacklisted);

        // Confirming without full prepayment must be blocked with 409
        using var confirmBlocked = await TestSignIn.PostJsonAsync(env.Admin, $"/api/v1/admin/retail/orders/{existingOrder.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = flaggedDetail.Order.RowVersion });
        Assert.Equal(HttpStatusCode.Conflict, confirmBlocked.StatusCode);

        // Subsequent order from another phone/email at the same normalized address also arrives flagged
        using var secondResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(item.Code, phone: "01088887777", email: "other@example.test"));
        Assert.Equal(HttpStatusCode.OK, secondResp.StatusCode);
        var secondOrder = (await secondResp.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.True((await env.Retail.Orders.GetAdminOrderDetailAsync(secondOrder.Id, false)).Order.IsBlacklisted);
    }

    [Fact]
    public async Task Preview_to_checkout_parity_matches_totals_offers_coupons_shipping_upfront_and_guards_drift()
    {
        await using var env = await Env.StartAsync(fixture);
        Guid cpuCatId, boardCatId, gpuCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var taxonomy = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            cpuCatId = (await taxonomy.SaveCategoryAsync(null, new CategoryInput("P06 CPUs", "p06-cpus", null, null, null, 0, true, null, "CPU", ShowInBuilder: true))).Id;
            boardCatId = (await taxonomy.SaveCategoryAsync(null, new CategoryInput("P06 Boards", "p06-boards", null, null, null, 1, true, null, "BOARD", ShowInBuilder: true))).Id;
            gpuCatId = (await taxonomy.SaveCategoryAsync(null, new CategoryInput("P06 GPUs", "p06-gpus", null, null, null, 2, true, null, "GPU", ShowInBuilder: true))).Id;

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Shipping with
            {
                FreeShippingEnabled = true,
                FreeShippingMinimum = 5000m,
                Groups = [new ShippingGroup { Name = "Cairo", Governorates = ["C"], Fee = 75m, DeliveryTime = "1-2 days" }]
            }, current.RowVersion, env.AdminId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Payment with
            {
                ShippingPaidUpfront = true,
                DepositRequired = true,
                DepositThreshold = 1000m,
                DepositPercent = 10m
            }, current.RowVersion, env.AdminId);
        }

        // GPU: Alone=2200, WithBoard=2100, InBuild=2000; cost=1200. Active offer=1900.
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06 Offer GPU", "New", 3, 1200m, 2000m, gpuCatId, WithBoardExtra: 100m, AloneExtra: 200m));
        await env.Retail.PublishAsync(gpu);
        var cpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06 CPU", "New", 2, 1000m, 1500m, cpuCatId, AloneExtra: 200m));
        await env.Retail.PublishAsync(cpu);

        using (var scope = env.Factory.Services.CreateScope())
        {
            var offers = scope.ServiceProvider.GetRequiredService<OfferService>();
            var createdOffer = await offers.CreateAsync(new OfferInput(
                "عرض P06", "P06 Offer", null, null,
                env.Clock.GetUtcNow().AddMinutes(-5), env.Clock.GetUtcNow().AddHours(2),
                Priority: 1,
                Items: [new OfferItemInput(gpu.Id, 1900m, OfferItemKind.StockItem, OfferDiscountType.FixedPrice, 1900m)]));
            await offers.SetPublishedAsync(createdOffer.Id, true, createdOffer.RowVersion);
        }

        await env.Retail.Coupons.CreateAsync(new CouponInput(
            "STACK100", "P06 Stack", CouponDiscountKind.Amount, 100m,
            IsActive: true, AllowWithOffers: true));

        var guest = env.NewAnonymousClient();

        // 1. Preview via /store/cart/evaluate
        using var evalResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } },
            couponCode = "STACK100",
            phone = "01007778888",
            governorate = "C",
            fulfillmentMethod = OrderFulfillment.Delivery
        });
        Assert.Equal(HttpStatusCode.OK, evalResp.StatusCode);
        var eval = (await evalResp.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.True(eval.CanCheckout);
        Assert.Equal(2200m, eval.OriginalSubtotal);
        Assert.Equal(300m, eval.OfferDiscountTotal);
        Assert.Equal(1900m, eval.ItemsSubtotalBeforeCoupon);
        Assert.Equal(100m, eval.CouponDiscount);
        Assert.Equal(1800m, eval.Subtotal);
        Assert.Equal(75m, eval.DeliveryFee);
        Assert.Equal(1875m, eval.Total);
        Assert.Equal(180m, eval.DepositAmount); // 10% of 1800
        Assert.Equal(255m, eval.UpfrontAmount); // 75 shipping + 180 deposit

        // 2. Preview via /storefront/checkout-quote agrees with /store/cart/evaluate
        using var quoteResp = await guest.GetAsync($"/api/v1/storefront/checkout-quote?governorate=C&subtotal={eval.Subtotal}&pickup=false");
        Assert.Equal(HttpStatusCode.OK, quoteResp.StatusCode);
        var quote = (await quoteResp.Content.ReadFromJsonAsync<CheckoutQuoteView>())!;
        Assert.Equal(eval.DeliveryFee, quote.ShippingFee);
        Assert.Equal(eval.DepositAmount, quote.Deposit);
        Assert.Equal(eval.UpfrontAmount, quote.UpfrontTotal);

        // 3. Stale expectedSubtotal -> 409 PRICE_CHANGED, no order saved
        using var driftResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(gpu.Code, phone: "01007778888", couponCode: "STACK100",
                expectedSubtotal: 2100m, expectedCouponDiscount: 100m, priceOption: OrderPriceOption.Alone));
        Assert.Equal(HttpStatusCode.Conflict, driftResp.StatusCode);
        using (var doc = JsonDocument.Parse(await driftResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("PRICE_CHANGED", doc.RootElement.GetProperty("code").GetString());
            Assert.Equal(1800m, doc.RootElement.GetProperty("actualSubtotal").GetDecimal());
        }

        // 4. BUNDLE_CONDITION_LOST (InBuild without board) -> 400
        using var bundleLost = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(cpu.Code, phone: "01007778888", priceOption: OrderPriceOption.InBuild));
        Assert.Equal(HttpStatusCode.BadRequest, bundleLost.StatusCode);
        using (var doc = JsonDocument.Parse(await bundleLost.Content.ReadAsStringAsync()))
            Assert.Equal("BUNDLE_CONDITION_LOST", doc.RootElement.GetProperty("code").GetString());

        // 5. WITH_BOARD_CONDITION_LOST (WithBoard without motherboard) -> 400
        using var withBoardLost = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(gpu.Code, phone: "01007778888", priceOption: OrderPriceOption.WithBoard));
        Assert.Equal(HttpStatusCode.BadRequest, withBoardLost.StatusCode);
        using (var doc = JsonDocument.Parse(await withBoardLost.Content.ReadAsStringAsync()))
            Assert.Equal("WITH_BOARD_CONDITION_LOST", doc.RootElement.GetProperty("code").GetString());

        // 6. Actual checkout with exact preview expectations matches 100%
        using var orderResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders",
            DeliveryPayload(gpu.Code, phone: "01007778888", couponCode: "STACK100",
                expectedSubtotal: eval.Subtotal, expectedCouponDiscount: eval.CouponDiscount,
                priceOption: OrderPriceOption.Alone, idempotencyKey: "p06-parity-order-1"));
        Assert.Equal(HttpStatusCode.OK, orderResp.StatusCode);
        var order = (await orderResp.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(eval.Subtotal, order.Subtotal);
        Assert.Equal(eval.CouponDiscount, order.CouponDiscount);
        Assert.Equal(eval.DeliveryFee, order.DeliveryFee);
        Assert.Equal(eval.Total, order.Total);
        Assert.Equal(eval.UpfrontAmount, order.UpfrontAmount);
        var line = Assert.Single(order.Items);
        Assert.Equal(2200m, line.OriginalUnitPrice);
        Assert.Equal(1900m, line.OfferUnitPrice);
        Assert.Equal(300m, line.OfferDiscountAmount);
    }

    [Fact]
    public async Task M83_to_M84_migration_upgrades_legacy_orders_cleanly_with_no_pending_model_changes()
    {
        var dbName = $"p06_m84_mig_{Guid.NewGuid():N}";
        await using (var admin = new NpgsqlConnection(fixture.ConnectionString))
        {
            await admin.OpenAsync();
            await using var cmd = admin.CreateCommand();
            cmd.CommandText = $"CREATE DATABASE \"{dbName}\"";
            await cmd.ExecuteNonQueryAsync();
        }
        var connStr = new NpgsqlConnectionStringBuilder(fixture.ConnectionString) { Database = dbName }.ConnectionString;
        var db = new OwnerBootstrapDatabase(connStr);
        await using (var before = db.CreateRetailContext())
        {
            await before.GetService<IMigrator>().MigrateAsync("20261219200002_M83_CouponOfferStackingAndStockItemPriceLabels");
            await before.Database.ExecuteSqlRawAsync("""
                INSERT INTO store_orders (
                    id, reference, tracking_token, channel, customer_name, phone_number, phone_has_whatsapp,
                    fulfillment_method, status, payment_status, payment_method, payment_required,
                    subtotal, coupon_discount, delivery_fee, total, upfront_amount, deposit_amount,
                    paid_amount, refunded_amount, is_blacklisted, reservation_auto_release,
                    created_at_utc, updated_at_utc, row_version
                ) VALUES (
                    '01950000-0000-7000-8000-000000000084', 'MAS-20261219-000084', 'legacy-track-m84', 'Online',
                    'Legacy Buyer', '01001112222', true, 'Pickup', 'New', 'Unpaid', 'CashOnDelivery', false,
                    1000.00, 0.00, 0.00, 1000.00, 0.00, 0.00, 0.00, 0.00, false, false,
                    TIMESTAMPTZ '2026-12-19 10:00:00+00', TIMESTAMPTZ '2026-12-19 10:00:00+00', 1
                );
                """);
        }

        await using (var after = db.CreateRetailContext())
        {
            await after.Database.MigrateAsync();
            Assert.False(after.Database.HasPendingModelChanges());
            var legacy = await after.Orders.AsNoTracking()
                .SingleAsync(o => o.Id == Guid.Parse("01950000-0000-7000-8000-000000000084"));
            Assert.Equal("MAS-20261219-000084", legacy.Reference);
            Assert.Null(legacy.CheckoutIdempotencyKey);
            Assert.Null(legacy.CheckoutRequestHash);
        }
    }
}
