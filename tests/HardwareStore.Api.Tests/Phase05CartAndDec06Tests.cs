using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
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
/// Phase 05 Package 3: Stateless Cart Evaluation & DEC-06 (bundle condition loss repricing, bundle-only removal,
/// hidden-item non-leak, stock/used/duplicate qty caps, active offer & read-only coupon preview, and checkout
/// 400 BUNDLE_CONDITION_LOST + 409 PRICE_CHANGED guards).
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase05CartAndDec06Tests(OwnerBootstrapPostgreSqlFixture fixture)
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
        public Guid BootstrapActorId { get; private set; }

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
            BootstrapActorId = await EmailCodeSignInTests.CreateAccountAsync(Database, "p05-cart-setup@example.test", verified: true, active: true,
                roleCode: "p05-cart-setup-role", "System.StoreSettings");
            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط والأحكام", "Terms and Conditions", "نص الشروط", "Terms body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, BootstrapActorId);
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
    public async Task Maintenance_rechecks_open_checkouts_and_only_allows_preview_or_owner()
    {
        await using var env = await Env.StartAsync(fixture);
        var guest = env.Anonymous;
        var settingsOnly = env.NewClient();
        await TestSignIn.SignInAsync(settingsOnly, env.Factory.Services, "p05-cart-setup@example.test");
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "preview@example.test", verified: true,
            active: true, roleCode: "maintenance-preview", "Storefront.PreviewMaintenance");
        var preview = env.NewClient();
        await TestSignIn.SignInAsync(preview, env.Factory.Services, "preview@example.test");
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "beta-owner@example.test", verified: true,
            active: true, roleCode: "Owner");
        var owner = env.NewClient();
        await TestSignIn.SignInAsync(owner, env.Factory.Services, "beta-owner@example.test");
        async Task CheckGate(HttpClient client, HttpStatusCode status)
        {
            using var response = await client.GetAsync("/internal/beta-access");
            Assert.Equal(status, response.StatusCode);
            Assert.True(response.Headers.CacheControl?.NoStore);
        }
        await CheckGate(guest, HttpStatusCode.Forbidden);
        await CheckGate(settingsOnly, HttpStatusCode.Forbidden);
        await CheckGate(preview, HttpStatusCode.NoContent);
        await CheckGate(owner, HttpStatusCode.NoContent);
        using var scope = env.Factory.Services.CreateScope();
        var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
        async Task SetMode(bool enabled)
        {
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { MaintenanceMode = enabled },
                current.RowVersion, env.BootstrapActorId);
        }
        // Empty cart cannot create a sale. A permitted request reaches the normal cart validation.
        async Task<HttpStatusCode> Submit(HttpClient client)
        {
            using var response = await TestSignIn.PostJsonAsync(client, "/api/v1/orders", new
            {
                customer = new { name = "Sample Buyer", phone = "01012340000", phoneHasWhatsApp = true },
                fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery,
                termsAccepted = true, items = Array.Empty<object>()
            });
            if (response.StatusCode == HttpStatusCode.Conflict)
                Assert.Contains("New orders are paused", await response.Content.ReadAsStringAsync());
            return response.StatusCode;
        }
        Assert.Equal(HttpStatusCode.BadRequest, await Submit(guest));
        await SetMode(true);
        Assert.Equal(HttpStatusCode.Conflict, await Submit(guest));
        Assert.Equal(HttpStatusCode.Conflict, await Submit(settingsOnly));
        Assert.Equal(HttpStatusCode.BadRequest, await Submit(preview));
        Assert.Equal(HttpStatusCode.BadRequest, await Submit(owner));
        await SetMode(false);
        Assert.Equal(HttpStatusCode.BadRequest, await Submit(guest));
    }

    [Fact]
    public async Task DEC_06_bundle_condition_loss_reprices_surviving_items_to_alone_removes_bundle_only_items_and_blocks_stale_in_build_checkout()
    {
        await using var env = await Env.StartAsync(fixture);
        Guid cpuCatId, boardCatId, ramCatId, coolCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var taxonomy = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            cpuCatId = (await taxonomy.SaveCategoryAsync(null, new CategoryInput("CPUs", "cart-cpus", null, null, null, 0, true, null, "CPU", ShowInBuilder: true))).Id;
            boardCatId = (await taxonomy.SaveCategoryAsync(null, new CategoryInput("Boards", "cart-boards", null, null, null, 1, true, null, "BOARD", ShowInBuilder: true))).Id;
            ramCatId = (await taxonomy.SaveCategoryAsync(null, new CategoryInput("RAM", "cart-ram", null, null, null, 2, true, null, "RAM", ShowInBuilder: true))).Id;
            coolCatId = (await taxonomy.SaveCategoryAsync(null, new CategoryInput("Coolers", "cart-coolers", null, null, null, 3, true, null, "COOL", ShowInBuilder: true))).Id;
        }

        // CPU: InBuild=3000, Alone=3400; Board: InBuild=2000, Alone=2300 (qty 1!); RAM: InBuild=1000, Alone=1200; Cooler: InBuild-only (500)
        var cpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("Ryzen 5 Cart", "New", 3, 2000m, 3000m, cpuCatId, AloneExtra: 400m));
        var board = await env.Retail.ReceiveItemAsync(new ReceiptLine("B550 Board Cart", "New", 1, 1400m, 2000m, boardCatId, AloneExtra: 300m));
        var ram = await env.Retail.ReceiveItemAsync(new ReceiptLine("DDR4 16GB Cart", "New", 3, 600m, 1000m, ramCatId, AloneExtra: 200m));
        var cooler = await env.Retail.ReceiveItemAsync(new ReceiptLine("Bundle-Only Cooler", "New", 3, 300m, 500m, coolCatId, AloneExtra: 100m));
        await env.Retail.PublishAsync(cpu);
        await env.Retail.PublishAsync(board);
        await env.Retail.PublishAsync(ram);
        await env.Retail.PublishAsync(cooler);
        var loadedCooler = await env.Retail.StockItems.GetAsync(cooler.Id, false, false);
        await env.Retail.StockItems.UpdateAsync(cooler.Id, new StockItemUpdate(
            loadedCooler.ModelName, loadedCooler.CategoryId, loadedCooler.BrandId, loadedCooler.ProductId, loadedCooler.Price,
            loadedCooler.WithBoardExtra, loadedCooler.AloneExtra, loadedCooler.WarrantyLabel, loadedCooler.WarrantyMonths,
            loadedCooler.HasBox, loadedCooler.IsHidden, loadedCooler.InternalNote, loadedCooler.Specs, loadedCooler.RowVersion,
            PriceOptions: new ItemPriceOptions(Alone: false, WithBoard: false, InBuild: true)));

        object[] cartLines =
        [
            new { code = cpu.Code, quantity = 1, priceOption = OrderPriceOption.InBuild, expectedUnitPrice = 3000m, expectedPriceOption = OrderPriceOption.InBuild },
            new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.InBuild, expectedUnitPrice = 2000m, expectedPriceOption = OrderPriceOption.InBuild },
            new { code = ram.Code, quantity = 1, priceOption = OrderPriceOption.InBuild, expectedUnitPrice = 1000m, expectedPriceOption = OrderPriceOption.InBuild },
            new { code = cooler.Code, quantity = 1, priceOption = OrderPriceOption.InBuild, expectedUnitPrice = 500m, expectedPriceOption = OrderPriceOption.InBuild }
        ];

        // 1. Before board sells out: all 4 lines stay InBuild, zero changes, subtotal = 6500
        using var initialRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = cartLines,
            fulfillmentMethod = OrderFulfillment.Pickup
        });
        Assert.Equal(HttpStatusCode.OK, initialRes.StatusCode);
        var initial = (await initialRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.True(initial.UsesBuildPrice);
        Assert.False(initial.BundleConditionLost);
        Assert.False(initial.HasChanges);
        Assert.False(initial.RequiresCustomerConfirmation);
        Assert.True(initial.CanCheckout);
        Assert.Equal(6500m, initial.Subtotal);
        Assert.Equal(4, initial.Lines.Count);

        // 2. Last motherboard sells out (POS confirm claims the sole unit!)
        var otherBuyer = await env.Retail.PosAsync(new PosSaleRequest(
            Customer, OrderFulfillment.Pickup, null,
            [new OrderLineRequest(board.Id, null, 1, OrderPriceOption.Alone, SalePrice: 2300m)],
            Payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 2300m)], Confirm: true), PosUnlimited);
        Assert.Equal(OrderStatus.Confirmed, otherBuyer.Status);

        // 3. DEC-06 re-evaluation: board -> RemovedOutOfStock, bundle-only cooler -> RemovedBundleOnly, CPU & RAM repriced InBuild -> Alone!
        using var afterRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = cartLines,
            fulfillmentMethod = OrderFulfillment.Pickup
        });
        Assert.Equal(HttpStatusCode.OK, afterRes.StatusCode);
        var after = (await afterRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.False(after.UsesBuildPrice);
        Assert.True(after.BundleConditionLost);
        Assert.True(after.HasChanges);
        Assert.True(after.RequiresCustomerConfirmation);
        Assert.True(after.CanCheckout);
        Assert.Equal(4600m, after.Subtotal); // 3400 + 1200

        var removedBoard = Assert.Single(after.RemovedLines, r => r.Code == board.Code);
        Assert.Equal((CartChangeReason.RemovedOutOfStock, "B550 Board Cart"), (removedBoard.Reason, removedBoard.ModelName));
        var removedCooler = Assert.Single(after.RemovedLines, r => r.Code == cooler.Code);
        Assert.Equal((CartChangeReason.RemovedBundleOnly, "Bundle-Only Cooler"), (removedCooler.Reason, removedCooler.ModelName));

        var cpuLine = Assert.Single(after.Lines, l => l.Code == cpu.Code);
        Assert.Equal((OrderPriceOption.Alone, OrderPriceOption.InBuild, 3400m, (decimal?)3000m, true),
            (cpuLine.PriceOption, cpuLine.PreviousPriceOption, cpuLine.UnitPrice, cpuLine.PreviousUnitPrice, cpuLine.PriceChanged));
        Assert.Contains(CartChangeReason.BundleConditionLost, cpuLine.Reasons);
        Assert.Contains(CartChangeReason.PriceChanged, cpuLine.Reasons);

        var ramLine = Assert.Single(after.Lines, l => l.Code == ram.Code);
        Assert.Equal((OrderPriceOption.Alone, OrderPriceOption.InBuild, 1200m, (decimal?)1000m, true),
            (ramLine.PriceOption, ramLine.PreviousPriceOption, ramLine.UnitPrice, ramLine.PreviousUnitPrice, ramLine.PriceChanged));
        Assert.Contains(CartChangeReason.BundleConditionLost, ramLine.Reasons);
        Assert.Contains(CartChangeReason.PriceChanged, ramLine.Reasons);

        // 4. Stale checkout trying to keep InBuild without board -> 400 with structured code = BUNDLE_CONDITION_LOST
        using var staleCheckout = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Stale Buyer", phone = "01012340000", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            items = new object[]
            {
                new { code = cpu.Code, quantity = 1, priceOption = OrderPriceOption.InBuild },
                new { code = ram.Code, quantity = 1, priceOption = OrderPriceOption.InBuild }
            }
        });
        Assert.Equal(HttpStatusCode.BadRequest, staleCheckout.StatusCode);
        using var staleDoc = JsonDocument.Parse(await staleCheckout.Content.ReadAsStringAsync());
        Assert.Equal("BUNDLE_CONDITION_LOST", staleDoc.RootElement.GetProperty("code").GetString());
    }

    [Fact]
    public async Task Cart_evaluate_enforces_hidden_non_leak_quantity_and_display_caps_offers_readonly_coupon_and_minimum_order()
    {
        await using var env = await Env.StartAsync(fixture);
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-cart-adm@example.test", verified: true, active: true,
            roleCode: "p05-cart-adm-role", "System.StoreSettings");
        var admin = env.NewClient();
        await TestSignIn.SignInAsync(admin, env.Factory.Services, "p05-cart-adm@example.test");

        // Configure MinimumOrder = 500 and FreeShipping = 2000
        using (var scope = env.Factory.Services.CreateScope())
        {
            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { MinimumOrderAmount = 500m }, current.RowVersion, env.BootstrapActorId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Shipping with { FreeShippingEnabled = true, FreeShippingMinimum = 2000m }, current.RowVersion, env.BootstrapActorId);
        }

        // New item with 3 real units but MaxDisplayedCount = 2; Used item (1 piece); Hidden item (must not leak name!)
        var capped = await env.Retail.ReceiveItemAsync(new ReceiptLine("Capped GPU", "New", 3, 500m, 1000m));
        await env.Retail.PublishAsync(capped);
        var loadedCapped = await env.Retail.StockItems.GetAsync(capped.Id, false, false);
        await env.Retail.StockItems.UpdateAsync(capped.Id, new StockItemUpdate(
            loadedCapped.ModelName, loadedCapped.CategoryId, loadedCapped.BrandId, loadedCapped.ProductId, loadedCapped.Price,
            loadedCapped.WithBoardExtra, loadedCapped.AloneExtra, loadedCapped.WarrantyLabel, loadedCapped.WarrantyMonths,
            loadedCapped.HasBox, loadedCapped.IsHidden, loadedCapped.InternalNote, loadedCapped.Specs, loadedCapped.RowVersion,
            MaxDisplayedCount: 2));

        var used = await env.Retail.ReceiveItemAsync(new ReceiptLine("Used SSD", "Used", 1, 150m, 300m));
        await env.Retail.PublishAsync(used);

        var secretHidden = await env.Retail.ReceiveItemAsync(new ReceiptLine("SECRET INTERNAL MODEL", "New", 2, 200m, 400m, IsHidden: true));

        // Publish active offer on Capped GPU: 1000 -> 850
        using var offerRes = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض سلة",
            titleEn = "Cart Offer",
            startsAtUtc = env.Clock.GetUtcNow().AddMinutes(-5),
            endsAtUtc = env.Clock.GetUtcNow().AddHours(2),
            priority = 5,
            items = new object[] { new { productId = capped.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 850m } }
        });
        var offer = (await offerRes.Content.ReadFromJsonAsync<OfferView>())!;
        await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion });

        // Create MaxUses=1 stackable coupon SAVE10 (10%, AllowWithOffers = true per P05-DEC-03 opt-in)
        await env.Retail.Coupons.CreateAsync(new CouponInput("SAVE10", "CartTest", CouponDiscountKind.Percent, 10m, MaxUses: 1, AllowWithOffers: true));

        using var evalRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            couponCode = "save10",
            phone = "01033334444",
            governorate = "C",
            fulfillmentMethod = OrderFulfillment.Delivery,
            lines = new object[]
            {
                new { code = capped.Code, quantity = 2, priceOption = OrderPriceOption.Alone, expectedUnitPrice = 1000m },
                new { code = capped.Code, quantity = 1, priceOption = OrderPriceOption.Alone, expectedUnitPrice = 1000m }, // exceeds cap of 2!
                new { code = used.Code, quantity = 3, priceOption = OrderPriceOption.Alone, expectedUnitPrice = 300m },    // Used clamped to 1!
                new { code = secretHidden.Code, quantity = 1, priceOption = OrderPriceOption.Alone }
            }
        });
        Assert.Equal(HttpStatusCode.OK, evalRes.StatusCode);
        var eval = (await evalRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;

        // Hidden item removed WITHOUT leaking its ModelName
        var hiddenRemoved = Assert.Single(eval.RemovedLines, r => r.Code == secretHidden.Code);
        Assert.Equal(CartChangeReason.RemovedUnavailable, hiddenRemoved.Reason);
        Assert.Null(hiddenRemoved.ModelName);

        // Duplicate line exceeding MaxDisplayedCount=2 removed as OutOfStock
        var dupRemoved = Assert.Single(eval.RemovedLines, r => r.Code == capped.Code);
        Assert.Equal(CartChangeReason.RemovedOutOfStock, dupRemoved.Reason);

        // Surviving capped line reflects active offer (1000 -> 850)
        var cappedLine = Assert.Single(eval.Lines, l => l.Code == capped.Code);
        Assert.Equal((2, 850m, 1000m, 850m, 300m, offer.Id, true),
            (cappedLine.Quantity, cappedLine.UnitPrice, cappedLine.OriginalUnitPrice, cappedLine.OfferUnitPrice,
                cappedLine.OfferDiscountAmount, cappedLine.OfferId, cappedLine.PriceChanged));
        Assert.Contains(CartChangeReason.OfferApplied, cappedLine.Reasons);

        // Used item clamped from 3 -> 1
        var usedLine = Assert.Single(eval.Lines, l => l.Code == used.Code);
        Assert.Equal((1, 3, 1), (usedLine.Quantity, usedLine.RequestedQuantity, usedLine.MaxQuantity));
        Assert.Contains(CartChangeReason.QuantityReduced, usedLine.Reasons);

        // Totals: 2*850 + 300 = 2000 pre-coupon; coupon 10% = 200; subtotal = 1800 (< 2000 free shipping -> remaining = 200)
        Assert.Equal((2300m, 300m, 2000m, 200m, 1800m),
            (eval.OriginalSubtotal, eval.OfferDiscountTotal, eval.ItemsSubtotalBeforeCoupon, eval.CouponDiscount, eval.Subtotal));
        Assert.Equal(200m, eval.FreeShippingRemaining);
        Assert.True(eval.MeetsMinimumOrder);
        Assert.True(eval.CanCheckout);
        Assert.True(eval.RequiresCustomerConfirmation);
        // Coupon was NEVER consumed by cart evaluation!
        Assert.Equal(0, (await env.Retail.Coupons.ListAsync(true)).Single(c => c.Code == "SAVE10").Uses);

        // Minimum order check: single Used SSD (300 < 500) -> MeetsMinimumOrder = false, CanCheckout = false
        using var belowMinRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            fulfillmentMethod = OrderFulfillment.Pickup,
            lines = new object[] { new { code = used.Code, quantity = 1, priceOption = OrderPriceOption.Alone, expectedUnitPrice = 300m } }
        });
        var belowMin = (await belowMinRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.False(belowMin.MeetsMinimumOrder);
        Assert.False(belowMin.CanCheckout);
    }

    [Fact]
    public async Task Checkout_expectedSubtotal_guard_returns_409_PRICE_CHANGED_without_consuming_coupon_and_succeeds_after_reconfirmation()
    {
        await using var env = await Env.StartAsync(fixture);
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-guard-adm@example.test", verified: true, active: true,
            roleCode: "p05-guard-adm-role", "System.StoreSettings");
        var admin = env.NewClient();
        await TestSignIn.SignInAsync(admin, env.Factory.Services, "p05-guard-adm@example.test");

        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("Guard Item", "New", 3, 500m, 1000m));
        await env.Retail.PublishAsync(item);
        await env.Retail.Coupons.CreateAsync(new CouponInput("GUARD10", "Ad", CouponDiscountKind.Percent, 10m, MaxUses: 1, AllowWithOffers: true));

        var endsAt = env.Clock.GetUtcNow().AddMinutes(10);
        using var offerRes = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض مؤقت",
            titleEn = "Short Offer",
            startsAtUtc = env.Clock.GetUtcNow().AddMinutes(-5),
            endsAtUtc = endsAt,
            priority = 1,
            items = new object[] { new { productId = item.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 850m } }
        });
        var offer = (await offerRes.Content.ReadFromJsonAsync<OfferView>())!;
        await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion });

        // 1. Evaluate while offer is active: 850 - 10% (85) = 765
        using var eval1Res = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            couponCode = "GUARD10",
            phone = "01077778888",
            fulfillmentMethod = OrderFulfillment.Pickup,
            lines = new object[] { new { code = item.Code, quantity = 1, priceOption = OrderPriceOption.Alone, expectedUnitPrice = 850m } }
        });
        var eval1 = (await eval1Res.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(765m, eval1.Subtotal);
        Assert.False(eval1.RequiresCustomerConfirmation);

        // 2. Offer expires before customer clicks Confirm!
        env.Clock.Advance(TimeSpan.FromMinutes(15));

        // 3. Submit checkout with stale expectedSubtotal = 765 -> 409 PRICE_CHANGED, 0 orders saved, coupon NOT consumed!
        using var conflictRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Guard Buyer", phone = "01077778888", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "GUARD10",
            expectedSubtotal = 765m,
            items = new object[] { new { code = item.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.Conflict, conflictRes.StatusCode);
        using var conflictDoc = JsonDocument.Parse(await conflictRes.Content.ReadAsStringAsync());
        Assert.Equal("PRICE_CHANGED", conflictDoc.RootElement.GetProperty("code").GetString());
        Assert.Equal(765m, conflictDoc.RootElement.GetProperty("expectedSubtotal").GetDecimal());
        Assert.Equal(900m, conflictDoc.RootElement.GetProperty("actualSubtotal").GetDecimal());
        Assert.Equal(0, (await env.Retail.Coupons.ListAsync(true)).Single(c => c.Code == "GUARD10").Uses);
        Assert.Empty(await env.Retail.Orders.ListOrdersAsync(null));

        // 4. Re-evaluate shows updated subtotal = 900 + RequiresCustomerConfirmation = true; confirming with 900 succeeds!
        using var eval2Res = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            couponCode = "GUARD10",
            phone = "01077778888",
            fulfillmentMethod = OrderFulfillment.Pickup,
            lines = new object[] { new { code = item.Code, quantity = 1, priceOption = OrderPriceOption.Alone, expectedUnitPrice = 850m } }
        });
        var eval2 = (await eval2Res.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(900m, eval2.Subtotal);
        Assert.True(eval2.RequiresCustomerConfirmation);
        Assert.Contains(CartChangeReason.PriceChanged, Assert.Single(eval2.Lines).Reasons);

        using var okRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Guard Buyer", phone = "01077778888", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "GUARD10",
            expectedSubtotal = 900m,
            items = new object[] { new { code = item.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, okRes.StatusCode);
        var placed = (await okRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal((900m, "GUARD10", 100m), (placed.Subtotal, placed.CouponCode, placed.CouponDiscount));
    }
}
