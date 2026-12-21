using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Common.Domain;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.Identity.Authorization;
using HardwareStore.Modules.PcBuilder;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Comprehensive PostgreSQL 17 + HTTP integration, concurrency, migration, and permission tests for the
/// Phase 05 Commercial Decisions Addendum (P05-DEC-01 .. P05-DEC-05).
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase05AddendumPostgreSqlTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string BeforeIdentityM71 = "20261213141000_M70_TesterRole";
    private const string BeforeStorefrontM77 = "20261218140000_M76_StorefrontCustomizerAndBanners";
    private const string BeforeRetailM83 = "20261219180001_M82_OrderItemOfferSnapshots";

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
            await env.PublishTermsAndEnableGuestCheckoutAsync();
            return env;
        }

        private async Task PublishTermsAndEnableGuestCheckoutAsync()
        {
            var bootstrapActor = await EmailCodeSignInTests.CreateAccountAsync(Database, "p05add-setup@example.test", verified: true, active: true,
                roleCode: "p05add-setup-role", "System.StoreSettings");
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

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 1. Migrations & Legacy Data Safety (M71 Identity, M77 Storefront, M83 Retail)
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Migrations_M71_M77_M83_upgrade_cleanly_with_no_pending_model_changes_and_safe_legacy_defaults()
    {
        var dbName = $"p05add_mig_{Guid.NewGuid():N}";
        await using (var admin = new NpgsqlConnection(fixture.ConnectionString))
        {
            await admin.OpenAsync();
            await using var cmd = admin.CreateCommand();
            cmd.CommandText = $"CREATE DATABASE \"{dbName}\"";
            await cmd.ExecuteNonQueryAsync();
        }

        var connStr = new NpgsqlConnectionStringBuilder(fixture.ConnectionString) { Database = dbName }.ConnectionString;
        var database = new OwnerBootstrapDatabase(connStr);

        // Migrate Identity/Catalog/Storefront/Retail to the migration right BEFORE our addendum migrations
        await using (var idBefore = database.CreateIdentityContext())
            await idBefore.GetService<IMigrator>().MigrateAsync(BeforeIdentityM71);
        await using (var cat = database.CreateCatalogContext())
        {
            await cat.Database.MigrateAsync();
            Assert.False(cat.Database.HasPendingModelChanges());
        }
        await using (var sfBefore = database.CreateStorefrontContext())
            await sfBefore.GetService<IMigrator>().MigrateAsync(BeforeStorefrontM77);
        await using (var rtBefore = database.CreateRetailContext())
            await rtBefore.GetService<IMigrator>().MigrateAsync(BeforeRetailM83);

        // Seed legacy rows BEFORE M71/M77/M83 (including an existing bootstrapped Owner role so M71's Owner backfill is verified!)
        var legacyOwnerRoleId = Guid.CreateVersion7();
        var legacyOfferId = Guid.CreateVersion7();
        var legacyCouponId = Guid.CreateVersion7();
        var legacyItemId = Guid.CreateVersion7();
        await using (var conn = new NpgsqlConnection(connStr))
        {
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $$"""
                INSERT INTO roles (id, code, name)
                VALUES ('{{legacyOwnerRoleId}}', 'Owner', 'Owner')
                ON CONFLICT DO NOTHING;
                INSERT INTO offers (id, title_ar, title_en, starts_at_utc, status, priority, created_at_utc, updated_at_utc, row_version)
                VALUES ('{{legacyOfferId}}', 'عرض قديم', 'Legacy Offer', NOW(), 'Draft', 0, NOW(), NOW(), 1);
                INSERT INTO coupons (id, code, source_name, discount_kind, discount_value, once_per_customer, is_active, created_at_utc, updated_at_utc, row_version)
                VALUES ('{{legacyCouponId}}', 'LEGACY10', 'Legacy', 'Percent', 10, true, true, NOW(), NOW(), 1);
                INSERT INTO stock_items (id, code, condition, model_name, model_key, slug, price, has_box, excluded_from_stock_value, is_hidden, specs, photos, created_at_utc, updated_at_utc, row_version)
                VALUES ('{{legacyItemId}}', 'MA-9001', 'New', 'Legacy GPU', 'legacygpu', 'legacy-gpu', 1000, true, false, false, '{}'::jsonb, '[]'::jsonb, NOW(), NOW(), 1);
                """;
            await cmd.ExecuteNonQueryAsync();
        }

        // Upgrade all 3 modules to latest and assert ZERO pending model changes
        await using (var idAfter = database.CreateIdentityContext())
        {
            await idAfter.Database.MigrateAsync();
            Assert.False(idAfter.Database.HasPendingModelChanges());
            Assert.True(await idAfter.Permissions.AnyAsync(p => p.Code == "Sales.ApproveBelowCostOffer"));
            var ownerHasPerm = await idAfter.RolePermissions.AnyAsync(rp => rp.Permission.Code == "Sales.ApproveBelowCostOffer" && rp.Role.Code == "Owner");
            Assert.True(ownerHasPerm);
            var nonOwnerHasPerm = await idAfter.RolePermissions.AnyAsync(rp => rp.Permission.Code == "Sales.ApproveBelowCostOffer" && rp.Role.Code != "Owner");
            Assert.False(nonOwnerHasPerm);
        }
        await using (var sfAfter = database.CreateStorefrontContext())
        {
            await sfAfter.Database.MigrateAsync();
            Assert.False(sfAfter.Database.HasPendingModelChanges());
            var offer = await sfAfter.Offers.SingleAsync(o => o.Id == legacyOfferId);
            Assert.False(offer.BelowCostApproved);
            Assert.Null(offer.BelowCostApprovedByUserAccountId);
        }
        await using (var rtAfter = database.CreateRetailContext())
        {
            await rtAfter.Database.MigrateAsync();
            Assert.False(rtAfter.Database.HasPendingModelChanges());
            var coupon = await rtAfter.Coupons.SingleAsync(c => c.Id == legacyCouponId);
            Assert.False(coupon.AllowWithOffers);
            var item = await rtAfter.StockItems.SingleAsync(s => s.Id == legacyItemId);
            Assert.Null(item.PriceLabels);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 2. P05-DEC-01 — POS Auto-Offers, Cap Exemption, Manual Override, Expiry Guard
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task P05_DEC_01_POS_auto_applies_offers_exempt_from_staff_cap_freezes_invoice_and_guards_expiry()
    {
        await using var env = await Env.StartAsync(fixture);
        var (_, adminEmail) = await env.CreateUserAsync("p05-pos-admin", "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder", "Inventory.ViewCosts", "Sales.ViewCustomerContact");
        var (_, cashierEmail) = await env.CreateUserAsync("p05-pos-cashier", "Sales.CreatePOS", "Sales.ViewCustomerContact");
        var admin = await env.SignInExistingAsync(adminEmail);
        var cashier = await env.SignInExistingAsync(cashierEmail);

        // Item: cost=500, price=1000. Active offer=700 (30% off — WAY above 10% staff cap!).
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("POS Offer GPU", "New", 5, 500m, 1000m));
        await env.Retail.PublishAsync(gpu);

        var now = env.Clock.GetUtcNow();
        using var createOffer = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض الكاشير 30%",
            titleEn = "POS 30% Offer",
            startsAtUtc = now.AddMinutes(-5),
            endsAtUtc = now.AddHours(1),
            priority = 10,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 700m } }
        });
        Assert.Equal(HttpStatusCode.OK, createOffer.StatusCode);
        var offer = (await createOffer.Content.ReadFromJsonAsync<OfferView>())!;
        using var pubOffer = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion });
        Assert.Equal(HttpStatusCode.OK, pubOffer.StatusCode);

        // 1. Cashier preview without manual price -> official offer 700 auto-applies, 0 warnings despite 30% > 10% cap, NO cost leaked!
        using var previewRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview", new
        {
            customer = new { name = "Walk-in Ali", phone = "01011223344", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            discount = 0m
        });
        Assert.Equal(HttpStatusCode.OK, previewRes.StatusCode);
        var preview = (await previewRes.Content.ReadFromJsonAsync<PosPreview>())!;
        Assert.Empty(preview.Warnings);
        Assert.Equal((1000m, 300m, 300m, 0m, 700m), (preview.LinesTotal, preview.Discount, preview.OfferDiscountTotal, preview.StaffDiscount, preview.Subtotal));
        Assert.Null(preview.CostTotal);
        Assert.Null(preview.Profit);
        var prevLine = Assert.Single(preview.Lines);
        Assert.Equal((700m, 300m, offer.Id, "عرض الكاشير 30%"), (prevLine.OfferUnitPrice, prevLine.OfferDiscountAmount, prevLine.OfferId, prevLine.OfferTitleAr));
        Assert.False(prevLine.BelowCost);

        // 2. Cashier adds 70 EGP extra staff discount (10% of post-offer 700 = 70 -> allowed; 71 -> 403 over cap!)
        using var overCapRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Walk-in Ali", phone = "01011223344", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            discount = 71m,
            confirm = true
        });
        Assert.Equal(HttpStatusCode.Forbidden, overCapRes.StatusCode);

        // 3. Complete POS sale matching preview (700 offer - 70 staff = 630) with ExpectedSubtotal guard -> succeeds & freezes DEC-02 snapshot!
        using var saleRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Walk-in Ali", phone = "01011223344", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            discount = 70m,
            expectedSubtotal = 630m,
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 630m } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.OK, saleRes.StatusCode);
        var sold = (await saleRes.Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(630m, sold.Subtotal);
        var soldLine = Assert.Single(sold.Items);
        Assert.Equal((1000m, 700m, 300m, 370m, offer.Id, "عرض الكاشير 30%"),
            (soldLine.OriginalUnitPrice, soldLine.OfferUnitPrice, soldLine.OfferDiscountAmount, soldLine.DiscountAmount, soldLine.OfferId, soldLine.OfferTitleAr));

        // 4. Manual SalePrice override (950) wins over offer (no false offer snapshot)
        using var manualRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Manual Buyer", phone = "01011223355", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone, salePrice = 950m } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.OK, manualRes.StatusCode);
        var manualOrder = (await manualRes.Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(950m, manualOrder.Subtotal);
        Assert.Null(Assert.Single(manualOrder.Items).OfferId);
        Assert.Null(Assert.Single(manualOrder.Items).OfferUnitPrice);

        // 5. Deliver the offer sale -> Invoice carries exact frozen offer snapshot even AFTER offer expires!
        using var prepRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{sold.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = sold.RowVersion });
        Assert.Equal(HttpStatusCode.OK, prepRes.StatusCode);
        var prepared = (await prepRes.Content.ReadFromJsonAsync<OrderView>())!;
        using var delivRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{sold.Id}/status",
            new { status = OrderStatus.Delivered, rowVersion = prepared.RowVersion });
        Assert.Equal(HttpStatusCode.OK, delivRes.StatusCode);

        // Advance clock past offer EndsAtUtc -> offer expires mid-sale!
        env.Clock.Advance(TimeSpan.FromHours(2));

        // Invoice of completed offer sale still shows frozen 700 offer price & 300 offer discount
        using var invRes = await admin.GetAsync($"/api/v1/admin/retail/orders/{sold.Id}/invoice");
        Assert.Equal(HttpStatusCode.OK, invRes.StatusCode);
        var invoice = (await invRes.Content.ReadFromJsonAsync<InvoiceDocument>())!;
        var invLine = Assert.Single(invoice.Invoice.Lines);
        Assert.Equal((1000m, 700m, 300m, 370m), (invLine.OriginalUnitPrice, invLine.OfferUnitPrice, invLine.OfferDiscountAmount, invLine.Discount));

        // Mid-sale expiry with stale ExpectedSubtotal = 700 -> 409 PRICE_CHANGED (actualSubtotal = 1000), nothing saved!
        var stockBeforeExpiredSale = (await env.Retail.StockItems.GetAsync(gpu.Id, false, false)).AvailableCount;
        using var staleSaleRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Late Buyer", phone = "01011223366", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            expectedSubtotal = 700m,
            confirm = true
        });
        Assert.Equal(HttpStatusCode.Conflict, staleSaleRes.StatusCode);
        var err = await staleSaleRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("PRICE_CHANGED", err.GetProperty("code").GetString());
        Assert.Equal(700m, err.GetProperty("expectedSubtotal").GetDecimal());
        Assert.Equal(1000m, err.GetProperty("actualSubtotal").GetDecimal());
        Assert.Equal(stockBeforeExpiredSale, (await env.Retail.StockItems.GetAsync(gpu.Id, false, false)).AvailableCount);
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 3. P05-DEC-03 — Best Offer, No Raise, Coupon Stacking, Cost Floor, Below-Cost Approval
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task P05_DEC_03_best_price_no_raise_coupon_stacking_default_false_and_per_unit_cost_floor_no_leak()
    {
        await using var env = await Env.StartAsync(fixture);
        var (adminId, adminEmail) = await env.CreateUserAsync("p05-dec03-admin", "System.StoreSettings", "Inventory.ViewCosts", "Sales.ApproveOrder");
        var (_, cashierEmail) = await env.CreateUserAsync("p05-dec03-cashier", "Sales.CreatePOS");
        var admin = await env.SignInExistingAsync(adminEmail);
        var cashier = await env.SignInExistingAsync(cashierEmail);

        // Setup CPU & BOARD categories for InBuild vs Offer comparison
        Guid cpuCatId, boardCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var tax = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            cpuCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("CPUs", "dec03-cpus", null, null, null, 0, true, null, "CPU", ShowInBuilder: true))).Id;
            boardCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("Boards", "dec03-boards", null, null, null, 1, true, null, "BOARD", ShowInBuilder: true))).Id;
        }

        // CPU: cost=700, InBuild=850, Alone=1100. Two offers: high-priority 950 vs lower-priority 900 -> best price = 900 for Alone,
        // and InBuild (850) must NEVER be raised to 900!
        var cpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("BestPrice CPU", "New", 5, 700m, 850m, cpuCatId, AloneExtra: 250m));
        var board = await env.Retail.ReceiveItemAsync(new ReceiptLine("Regular Board", "New", 5, 500m, 1000m, boardCatId));
        var lowMargin = await env.Retail.ReceiveItemAsync(new ReceiptLine("Low Margin SSD", "New", 5, 990m, 1000m)); // headroom = 10
        var highMargin = await env.Retail.ReceiveItemAsync(new ReceiptLine("High Margin Case", "New", 5, 1200m, 2000m)); // headroom = 800
        var exactCost3 = await env.Retail.ReceiveItemAsync(new ReceiptLine("Exact 3x100 Item", "New", 3, 100m, 100m)); // 3 * 100 = 300 exact
        await env.Retail.PublishAsync(cpu);
        await env.Retail.PublishAsync(board);
        await env.Retail.PublishAsync(lowMargin);
        await env.Retail.PublishAsync(highMargin);
        await env.Retail.PublishAsync(exactCost3);

        var now = env.Clock.GetUtcNow();
        foreach (var (title, prio, price) in new[] { ("Higher Priority 950", 100, 950m), ("Better Price 900", 1, 900m) })
        {
            using var res = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
            {
                titleAr = title, titleEn = title, startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(2), priority = prio,
                items = new[] { new { productId = cpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = price } }
            });
            var o = (await res.Content.ReadFromJsonAsync<OfferView>())!;
            (await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{o.Id}/publish", new { rowVersion = o.RowVersion })).Dispose();
        }

        // 1. Best price (900 wins over higher-priority 950) in Catalog & Details & Cart
        var detail = await env.Anonymous.GetFromJsonAsync<StoreItemDetail>($"/api/v1/store/items/{cpu.Code}");
        Assert.Equal(900m, detail!.OfferPrice);

        // 2. Never raise InBuild (850 < 900): CPU+BOARD InBuild keeps 850 (no offer applied on CPU)
        using var inBuildEvalRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[]
            {
                new { code = cpu.Code, quantity = 1, priceOption = OrderPriceOption.InBuild },
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.InBuild }
            }
        });
        var inBuildEval = (await inBuildEvalRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        var cpuLine = inBuildEval.Lines.Single(l => l.Code == cpu.Code);
        Assert.Equal(850m, cpuLine.UnitPrice);
        Assert.Null(cpuLine.OfferUnitPrice);

        // 3. Default coupon (AllowWithOffers = false):
        await env.Retail.Coupons.CreateAsync(new CouponInput("NOSTACK10", "Ad", CouponDiscountKind.Percent, 10m, OncePerCustomer: false));
        // 3a. All-offer cart -> NotCombinableWithOffers
        using var allOfferCartRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = cpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } },
            couponCode = "NOSTACK10"
        });
        var allOfferCart = (await allOfferCartRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(CouponProblem.NotCombinableWithOffers, allOfferCart.Coupon!.Problem);
        Assert.Equal(0m, allOfferCart.CouponDiscount);

        // 3b. Mixed cart (offer CPU 900 + regular board 1000) -> 10% applies ONLY to board (100 off, excludedOfferLinesCount = 1)
        using var mixedCartRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[]
            {
                new { code = cpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone }
            },
            couponCode = "NOSTACK10"
        });
        var mixedCart = (await mixedCartRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Null(mixedCart.Coupon!.Problem);
        Assert.Equal((100m, 1000m, 1), (mixedCart.CouponDiscount, mixedCart.Coupon.EligibleSubtotal, mixedCart.Coupon.ExcludedOfferLinesCount));
        Assert.Equal(1800m, mixedCart.Subtotal);

        // 4. Explicit AllowWithOffers = true -> stacks on offer line (10% of 900 = 90, net 810 >= cost 700)
        await env.Retail.Coupons.CreateAsync(new CouponInput("STACK10", "Ad", CouponDiscountKind.Percent, 10m, OncePerCustomer: false, AllowWithOffers: true));
        using var stackedRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Stacker", phone = "01033334444", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "STACK10",
            items = new[] { new { code = cpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, stackedRes.StatusCode);
        var stackedOrder = (await stackedRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal((90m, 810m), (stackedOrder.CouponDiscount, stackedOrder.Subtotal));

        // 5. Per-unit cost protection on coupons:
        // 5a. Low-margin item (1000, cost 990 -> headroom 10) + 100 EGP coupon -> rejected with customer-safe DiscountNotAllowed (no cost leak!)
        await env.Retail.Coupons.CreateAsync(new CouponInput("BIG100", "Ad", CouponDiscountKind.Amount, 100m, OncePerCustomer: false));
        using var costBlockCartRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = lowMargin.Code, quantity = 1, priceOption = OrderPriceOption.Alone } },
            couponCode = "BIG100"
        });
        var costBlockCart = (await costBlockCartRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(CouponProblem.DiscountNotAllowed, costBlockCart.Coupon!.Problem);
        Assert.Equal(0m, costBlockCart.CouponDiscount);

        // 5b. Mixed-margin cart (lowMargin headroom 10 + highMargin headroom 800) + BIG100 -> redistributes 10 to lowMargin, 90 to highMargin!
        using var mixedMarginOrderRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Redist Buyer", phone = "01033335555", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "BIG100",
            items = new[]
            {
                new { code = lowMargin.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = highMargin.Code, quantity = 1, priceOption = OrderPriceOption.Alone }
            }
        });
        Assert.Equal(HttpStatusCode.OK, mixedMarginOrderRes.StatusCode);
        var mixedMarginOrder = (await mixedMarginOrderRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal((100m, 2900m), (mixedMarginOrder.CouponDiscount, mixedMarginOrder.Subtotal));
        var lowLine = mixedMarginOrder.Items.Single(i => i.Code == lowMargin.Code);
        var highLine = mixedMarginOrder.Items.Single(i => i.Code == highMargin.Code);
        Assert.Equal(10m, lowLine.DiscountAmount);   // 1000 - 10 = 990 == exact cost!
        Assert.Equal(90m, highLine.DiscountAmount);  // 2000 - 90 = 1910 >= 1200 cost!

        // 6. 3 x 100.00 at exact cost 100.00 -> AllocateEqual produces exact [100, 100, 100], zero phantom -0.01 loss!
        using var exact3Res = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Rounding Buyer", phone = "01033336666", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = exactCost3.Id, quantity = 3, priceOption = OrderPriceOption.Alone } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.OK, exact3Res.StatusCode);
        var exact3Order = (await exact3Res.Content.ReadFromJsonAsync<OrderView>())!;
        await using (var db = env.Database.CreateRetailContext())
        {
            var comps = await db.OrderItemComponents.Where(c => c.OrderItem.OrderId == exact3Order.Id).ToListAsync();
            Assert.Equal(3, comps.Count);
            Assert.All(comps, c => Assert.Equal((100m, 100m, 0m), (c.RevenueAmount, c.CostAmount, c.NetProfit)));
        }

        // 7. Unauthorized cashier (no Inventory.ViewCosts, no Sales.OverrideMinimumPrice) trying below-cost price (950 < 990 within 10% cap):
        // Preview must NOT expose BelowCost or mention "cost"; Sell must reject 403 without mentioning "cost"!
        using var unauthPrevRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview", new
        {
            customer = new { name = "Low Price Try", phone = "01033337777", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = lowMargin.Id, quantity = 1, priceOption = OrderPriceOption.Alone, salePrice = 950m } }
        });
        Assert.Equal(HttpStatusCode.OK, unauthPrevRes.StatusCode);
        var unauthPrev = (await unauthPrevRes.Content.ReadFromJsonAsync<PosPreview>())!;
        Assert.False(Assert.Single(unauthPrev.Lines).BelowCost);
        Assert.Null(Assert.Single(unauthPrev.Lines).Cost);
        Assert.DoesNotContain(unauthPrev.Warnings, w => w.Contains("cost", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(unauthPrev.Warnings, w => w.Contains("minimum price", StringComparison.OrdinalIgnoreCase));

        using var unauthSellRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Low Price Try", phone = "01033337777", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = lowMargin.Id, quantity = 1, priceOption = OrderPriceOption.Alone, salePrice = 950m } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.Forbidden, unauthSellRes.StatusCode);
        var unauthBody = await unauthSellRes.Content.ReadAsStringAsync();
        Assert.DoesNotContain("cost", unauthBody, StringComparison.OrdinalIgnoreCase);

        // 8. Partial return on a delivered POS order combining official offer (CPU 900) + stackable coupon (STACK10 -> CPU net 810, Board net 900, paid 1710):
        // Refund cap must equal actual net paid (810, NOT pre-coupon 900 or original 1100) and inspect cleanly without negative balance.
        using var stackedPosRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Partial Return Buyer", phone = "01033338888", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            couponCode = "STACK10",
            items = new[]
            {
                new { stockItemId = cpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { stockItemId = board.Id, quantity = 1, priceOption = OrderPriceOption.Alone }
            },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1710m } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.OK, stackedPosRes.StatusCode);
        var stackedPosOrder = (await stackedPosRes.Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal((190m, 1710m, 1710m), (stackedPosOrder.CouponDiscount, stackedPosOrder.Subtotal, stackedPosOrder.PaidAmount));
        using var prepPosRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{stackedPosOrder.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = stackedPosOrder.RowVersion, notes = "Preparing at store" });
        Assert.Equal(HttpStatusCode.OK, prepPosRes.StatusCode);
        var preparedPosOrder = (await prepPosRes.Content.ReadFromJsonAsync<OrderView>())!;

        var stackedUnitIds = preparedPosOrder.Items.SelectMany(i => i.Components).Select(c => c.UnitId).ToList();
        using var deliverPosRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{preparedPosOrder.Id}/status",
            new
            {
                status = OrderStatus.Delivered,
                rowVersion = preparedPosOrder.RowVersion,
                notes = "Handed over at store",
                missingSerialReasons = stackedUnitIds.Select(uid => new { unitId = uid, reason = "Bulk accessory unit without manufacturer serial" }).ToArray()
            });
        Assert.Equal(HttpStatusCode.OK, deliverPosRes.StatusCode);

        var cpuItem = stackedPosOrder.Items.Single(i => i.StockItemId == cpu.Id);
        var cpuUnitId = Assert.Single(cpuItem.Components).UnitId;
        var overRefundEx = await Assert.ThrowsAsync<RetailException>(() =>
            env.Retail.Returns.CreateReturnAsync(new ReturnCreateRequest(stackedPosOrder.Id, cpuItem.Id, cpuUnitId, 900m, "Over net cap"), adminId));
        Assert.Equal(400, overRefundEx.StatusCode);

        var openedReturn = await env.Retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(stackedPosOrder.Id, cpuItem.Id, cpuUnitId, 810m, "Partial return at exact net"), adminId);
        var inspectedReturn = await env.Retail.Returns.InspectReturnAsync(
            openedReturn.Id, new ReturnInspectRequest("New", "Clean restock", openedReturn.RowVersion), adminId);
        Assert.Equal(ReturnStatus.Inspected, inspectedReturn.Status);
        await using (var db = env.Database.CreateRetailContext())
        {
            var afterReturnOrder = await db.Orders.SingleAsync(o => o.Id == stackedPosOrder.Id);
            Assert.Equal((1710m, 810m), (afterReturnOrder.PaidAmount, afterReturnOrder.RefundedAmount));
        }
    }

    [Fact]
    public async Task P05_DEC_03_owner_below_cost_offer_requires_OwnerOnly_StepUp_audit_and_strictly_isolates_scope()
    {
        await using var env = await Env.StartAsync(fixture);
        var (_, staffEmail) = await env.CreateUserAsync("p05-bc-staff", "System.StoreSettings", "Inventory.ViewCosts");
        var (ownerId, ownerEmail) = await env.CreateUserAsync("p05-bc-owner",
            "System.StoreSettings", "Inventory.ViewCosts", "Sales.ApproveBelowCostOffer", "Sales.CreatePOS", "Sales.ApproveOrder", "Sales.ViewOrders", "Sales.ViewCustomerContact");
        var (_, cashierEmail) = await env.CreateUserAsync("p05-bc-cashier", "Sales.CreatePOS");
        var settingsStaff = await env.SignInExistingAsync(staffEmail);
        var owner = await env.SignInExistingAsync(ownerEmail);
        var cashier = await env.SignInExistingAsync(cashierEmail);

        // Receive 1 unit at cost 1000, regular price 1200 (partner-financed to verify partner warning flag!)
        var partner = await env.Retail.Partners.CreateAsync(new PartnerRequest("Test Partner", "01099887766", new DateOnly(2026, 1, 1), 30m, PartnerBasis.FinancedParts, LossSharingEnabled: true));
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("Clearance GPU", "New", 1, 1000m, 1200m, PartnerId: partner.Id));
        await env.Retail.PublishAsync(gpu);

        var now = env.Clock.GetUtcNow();

        // 1. Non-owner staff cannot create below-cost draft (403 PERMISSION_REQUIRED)
        using var staffDraftRes = await TestSignIn.PostJsonAsync(settingsStaff, "/api/v1/admin/content/offers", new
        {
            titleAr = "محاولة موظف", titleEn = "Staff Try", startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3),
            priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        Assert.Equal(HttpStatusCode.Forbidden, staffDraftRes.StatusCode);

        // 2. Owner cannot create unbounded below-cost draft (EndsAtUtc required -> 400)
        using var unboundedRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "بدون نهاية", titleEn = "No End", startsAtUtc = now.AddMinutes(-5), endsAtUtc = (DateTimeOffset?)null,
            priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        Assert.Equal(HttpStatusCode.BadRequest, unboundedRes.StatusCode);

        // 3. Owner creates bounded below-cost draft (900 < cost 1000)
        using var draftRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "تصفية المالك", titleEn = "Owner Clearance", startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3),
            priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        Assert.Equal(HttpStatusCode.OK, draftRes.StatusCode);
        var draft = (await draftRes.Content.ReadFromJsonAsync<OfferView>())!;
        Assert.False(draft.BelowCostApproved);

        // 4. Cannot publish before approval -> 400 BELOW_COST_APPROVAL_REQUIRED
        using var earlyPubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/publish", new { rowVersion = draft.RowVersion });
        Assert.Equal(HttpStatusCode.BadRequest, earlyPubRes.StatusCode);
        Assert.Equal("BELOW_COST_APPROVAL_REQUIRED", (await earlyPubRes.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        // 5. Non-owner cannot preview or approve (403)
        Assert.Equal(HttpStatusCode.Forbidden, (await settingsStaff.GetAsync($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await TestSignIn.PostJsonAsync(settingsStaff, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Not owner", rowVersion = draft.RowVersion })).StatusCode);

        // 6. Owner previews impact (sees exact cost/loss/partner warning/scopeHash)
        using var impactRes = await owner.GetAsync($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview");
        Assert.Equal(HttpStatusCode.OK, impactRes.StatusCode);
        var impact = (await impactRes.Content.ReadFromJsonAsync<OfferBelowCostImpactView>())!;
        Assert.True(impact.HasBoundedWindow);
        Assert.True(impact.HasPartnerFinancedUnits);
        Assert.Equal((1, 100m), (impact.TotalAffectedUnits, impact.TotalMaxExposure));
        var impactItem = Assert.Single(impact.Items);
        Assert.Equal((1000m, 1000m, 900m, 100m, 1), (impactItem.MinUnitCost, impactItem.MaxUnitCost, impactItem.OfferPrice, impactItem.MaxLossPerUnit, impactItem.PartnerFinancedUnitsCount));

        // 7. Approve without X-Step-Up-Code -> 403
        using var noStepUpRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Clearance of last unit before refresh", rowVersion = draft.RowVersion, scopeHash = impact.ScopeHash });
        Assert.Equal(HttpStatusCode.Forbidden, noStepUpRes.StatusCode);

        // 8. Approve WITH Step-Up -> 200 + SecurityAuditEvent("Offer.BelowCostApproved") recorded!
        var stepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        using var approveRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Clearance of last unit before refresh", rowVersion = draft.RowVersion, scopeHash = impact.ScopeHash }, stepUp);
        Assert.Equal(HttpStatusCode.OK, approveRes.StatusCode);
        var approved = (await approveRes.Content.ReadFromJsonAsync<OfferView>())!;
        Assert.True(approved.BelowCostApproved);
        Assert.Equal(ownerId, approved.BelowCostApprovedByUserAccountId);
        Assert.Equal("Clearance of last unit before refresh", approved.BelowCostApprovalReason);

        using (var scope = env.Factory.Services.CreateScope())
        {
            var auditFactory = scope.ServiceProvider.GetRequiredService<IDbContextFactory<SecurityAuditDbContext>>();
            await using var auditDb = await auditFactory.CreateDbContextAsync();
            Assert.True(await auditDb.SecurityAuditEvents.AnyAsync(e => e.EventType == "Offer.BelowCostApproved" && e.ActorUserAccountId == ownerId));
        }

        // 9. Publish now succeeds!
        using var pubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{approved.Id}/publish", new { rowVersion = approved.RowVersion });
        Assert.Equal(HttpStatusCode.OK, pubRes.StatusCode);
        var published = (await pubRes.Content.ReadFromJsonAsync<OfferView>())!;

        // 10. Consistent across Catalog, Details, Cart, Quote, POS!
        var storeDetail = await env.Anonymous.GetFromJsonAsync<StoreItemDetail>($"/api/v1/store/items/{gpu.Code}");
        Assert.Equal(900m, storeDetail!.OfferPrice);

        using var quoteRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/quote",
            new { items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } } });
        Assert.Equal(HttpStatusCode.OK, quoteRes.StatusCode);
        var quoteDoc = (await quoteRes.Content.ReadFromJsonAsync<QuoteDocument>())!;
        Assert.Equal(900m, quoteDoc.Quote.Total);

        // 11. Scope isolation:
        // 11a. Stackable coupon CANNOT discount approved below-cost unit further (DiscountNotAllowed)!
        await env.Retail.Coupons.CreateAsync(new CouponInput("EXTRA5", "Ad", CouponDiscountKind.Percent, 5m, OncePerCustomer: false, AllowWithOffers: true));
        using var cartWithCouponRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } },
            couponCode = "EXTRA5"
        });
        var cartWithCoupon = (await cartWithCouponRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(900m, cartWithCoupon.ItemsSubtotalBeforeCoupon);
        Assert.Equal(CouponProblem.DiscountNotAllowed, cartWithCoupon.Coupon!.Problem);
        Assert.Equal(0m, cartWithCoupon.CouponDiscount);

        // 11b. Cashier CANNOT add even 1 EGP extra staff discount on top of approved below-cost offer (403)!
        using var extraStaffRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Cashier Extra Try", phone = "01044445555", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            discount = 1m,
            confirm = true
        });
        Assert.Equal(HttpStatusCode.Forbidden, extraStaffRes.StatusCode);

        // 11c. Restocking a NEW unit (cost 1000) does NOT inherit the below-cost approval!
        await env.Retail.StockItems.RestockAsync(gpu.Id, new RestockRequest(1, 1000m, "New Batch"));
        // Buying qty=2 (old approved unit + new unapproved unit): new unit is NOT approved -> offer does NOT drop new unit below cost!
        using var qty2CartRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = gpu.Code, quantity = 2, priceOption = OrderPriceOption.Alone } }
        });
        var qty2Cart = (await qty2CartRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(2400m, qty2Cart.Subtotal); // Regular price 1200 * 2 (unapproved unit protected!)
        Assert.Null(Assert.Single(qty2Cart.Lines).OfferUnitPrice);

        // Cashier sells the 1 approved unit at 900 -> succeeds!
        using var sellApprovedRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Approved Unit Buyer", phone = "01044446666", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 900m } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.OK, sellApprovedRes.StatusCode);
        var approvedSale = (await sellApprovedRes.Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(900m, approvedSale.Subtotal);

        // Now ONLY the newly restocked unit remains -> offer automatically stops applying (back to 1200)!
        var afterApprovedSold = await env.Anonymous.GetFromJsonAsync<StoreItemDetail>($"/api/v1/store/items/{gpu.Code}");
        Assert.Null(afterApprovedSold!.OfferPrice);

        // 11d. Unpublishing and editing the offer invalidates previous below-cost approval!
        using var unpubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{published.Id}/unpublish", new { rowVersion = published.RowVersion });
        var unpub = (await unpubRes.Content.ReadFromJsonAsync<OfferView>())!;
        using var editRes = await TestSignIn.SendJsonAsync(owner, HttpMethod.Put, $"/api/v1/admin/content/offers/{unpub.Id}", new
        {
            titleAr = "تصفية معدلة", titleEn = "Edited Clearance", startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(4),
            priority = 5, rowVersion = unpub.RowVersion, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 880m } }
        });
        Assert.Equal(HttpStatusCode.OK, editRes.StatusCode);
        var edited = (await editRes.Content.ReadFromJsonAsync<OfferView>())!;
        Assert.False(edited.BelowCostApproved);
        using var repubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{edited.Id}/publish", new { rowVersion = edited.RowVersion });
        Assert.Equal(HttpStatusCode.BadRequest, repubRes.StatusCode);
        Assert.Equal("BELOW_COST_APPROVAL_REQUIRED", (await repubRes.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 4. P05-DEC-04 — Guest (Optional Email), Signed-In + Phone Identity, POS Isolation, Phone Change, Concurrency, Cancel/Retry
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task P05_DEC_04_guest_without_email_signed_in_account_phone_POS_isolation_phone_change_concurrency_and_retry()
    {
        await using var env = await Env.StartAsync(fixture);
        var (customer1Id, c1Email) = await env.CreateUserAsync("p05-cust1");
        var (_, c2Email) = await env.CreateUserAsync("p05-cust2");
        var (_, cashierEmail) = await env.CreateUserAsync("p05-c04-cashier", "Sales.CreatePOS", "Sales.ViewCustomerContact");
        var (_, adminEmail) = await env.CreateUserAsync("p05-c04-admin", "Sales.ApproveOrder", "Sales.ViewOrders");
        var customer1 = await env.SignInExistingAsync(c1Email);
        var customer2 = await env.SignInExistingAsync(c2Email);
        var cashier = await env.SignInExistingAsync(cashierEmail);
        var admin = await env.SignInExistingAsync(adminEmail);

        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("Coupon Identity GPU", "New", 30, 500m, 1000m));
        await env.Retail.PublishAsync(gpu);
        await env.Retail.Coupons.CreateAsync(new CouponInput("ONCE100", "Promo", CouponDiscountKind.Amount, 100m, OncePerCustomer: true));

        int identityUsersBefore;
        await using (var idDb = env.Database.CreateIdentityContext())
            identityUsersBefore = await idDb.UserAccounts.CountAsync();

        // 1. Guest WITHOUT email & WITHOUT login succeeds with coupon, creates ZERO UserAccount rows!
        using var guestRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Guest NoEmail", phone = "01055551111", phoneHasWhatsApp = true, email = (string?)null },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "ONCE100",
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, guestRes.StatusCode);
        var guestOrder = (await guestRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Null(guestOrder.CustomerEmail);
        Assert.Equal((100m, 900m), (guestOrder.CouponDiscount, guestOrder.Subtotal));

        await using (var idDb = env.Database.CreateIdentityContext())
            Assert.Equal(identityUsersBefore, await idDb.UserAccounts.CountAsync());

        // 2. All Egyptian phone formatting variants block reuse for guest (HTTP check + direct PG17 OrderService checks for all 4 variants to stay within IP checkout rate limit)
        using (var httpDupRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Guest Retry HTTP", phone = "+20 0105 555 1111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "ONCE100",
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, httpDupRes.StatusCode);
            var httpDupErr = await httpDupRes.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal(CouponProblem.AlreadyUsed, httpDupErr.GetProperty("errors").GetProperty("couponCode")[0].GetString());
        }

        foreach (var variant in new[] { "+20 105 555 1111", "+20 0105 555 1111", "0020 105 555 1111", "0020 0105 555 1111" })
        {
            var ex = await Assert.ThrowsAsync<RetailException>(() =>
                env.Retail.CheckoutAsync(Checkout([StockLine(gpu.Id)], OrderFulfillment.Pickup, phone: variant) with { CouponCode = "ONCE100" }));
            Assert.Equal(400, ex.StatusCode);
            Assert.NotNull(ex.Errors);
            Assert.Equal(CouponProblem.AlreadyUsed, ex.Errors!["couponCode"][0]);
        }

        // 3. Signed-in customer1 uses ONCE100 with phone A -> blocked both when customer1 switches to phone B AND when customer2 tries phone A!
        using var c1Res = await TestSignIn.PostJsonAsync(customer1, "/api/v1/orders", new
        {
            customer = new { name = "Signed Cust 1", phone = "01055552222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "ONCE100",
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, c1Res.StatusCode);

        // Same signed-in account, DIFFERENT phone -> AlreadyUsed (account match)
        using var c1DiffPhone = await TestSignIn.PostJsonAsync(customer1, "/api/v1/orders", new
        {
            customer = new { name = "Signed Cust 1", phone = "01055553333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "ONCE100",
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.BadRequest, c1DiffPhone.StatusCode);
        Assert.Equal(CouponProblem.AlreadyUsed, (await c1DiffPhone.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors").GetProperty("couponCode")[0].GetString());

        // Different signed-in account (customer2), SAME phone -> AlreadyUsed (phone match)
        using var c2SamePhone = await TestSignIn.PostJsonAsync(customer2, "/api/v1/orders", new
        {
            customer = new { name = "Signed Cust 2", phone = "+20 0105 555 2222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "ONCE100",
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.BadRequest, c2SamePhone.StatusCode);
        Assert.Equal(CouponProblem.AlreadyUsed, (await c2SamePhone.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors").GetProperty("couponCode")[0].GetString());

        // 4. POS NEVER uses cashier's staff UserAccountId as customer identity:
        // Same cashier rings up TWO distinct walk-in customers with ONCE100 -> BOTH succeed!
        foreach (var walkInPhone in new[] { "01066661111", "01066662222" })
        {
            using var posRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
            {
                customer = new { name = "Walk-in", phone = walkInPhone, phoneHasWhatsApp = true },
                fulfillmentMethod = OrderFulfillment.Pickup,
                items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
                couponCode = "ONCE100",
                confirm = true
            });
            Assert.Equal(HttpStatusCode.OK, posRes.StatusCode);
            var posOrder = (await posRes.Content.ReadFromJsonAsync<OrderView>())!;
            Assert.Null(posOrder.UserAccountId);
            Assert.Equal(100m, posOrder.CouponDiscount);
        }

        // Standalone /store/coupons/check with channel=Store ignores signed-in account (customer1 already used ONCE100 online, but Store check for fresh phone succeeds!)
        using var storeCheckRes = await TestSignIn.PostJsonAsync(customer1, "/api/v1/store/coupons/check",
            new { code = "ONCE100", orderTotal = 1000m, phone = "01066669999", channel = OrderChannel.Store });
        var storeCheck = (await storeCheckRes.Content.ReadFromJsonAsync<CouponCheckView>())!;
        Assert.Null(storeCheck.Problem);
        Assert.Equal(100m, storeCheck.Discount);

        // 5. Phone change during sale (Cart & POS) even when item subtotal did NOT change -> invalidates preview, shows reason, requires confirmation!
        using var phoneChangeCartRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone, expectedUnitPrice = 1000m } },
            couponCode = "ONCE100",
            previousPhone = "01077770000",
            phone = "+20 0105 555 1111", // guest phone that already used ONCE100!
            expectedCouponDiscount = 100m,
            expectedSubtotal = 900m
        });
        var phoneChangeCart = (await phoneChangeCartRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal("01055551111", phoneChangeCart.EvaluatedPhone);
        Assert.True(phoneChangeCart.CouponChanged);
        Assert.Equal(CouponProblem.AlreadyUsed, phoneChangeCart.CouponChangeReason);
        Assert.Equal(0m, phoneChangeCart.CouponDiscount);
        Assert.Equal(1000m, phoneChangeCart.Subtotal);
        Assert.True(phoneChangeCart.HasChanges);
        Assert.True(phoneChangeCart.RequiresCustomerConfirmation);

        using var phoneChangePosRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview", new
        {
            customer = new { name = "POS Changed", phone = "+20 0106 666 1111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            couponCode = "ONCE100",
            previousPhone = "01077770000",
            expectedCouponDiscount = 100m,
            expectedSubtotal = 900m
        });
        var phoneChangePos = (await phoneChangePosRes.Content.ReadFromJsonAsync<PosPreview>())!;
        Assert.Equal("01066661111", phoneChangePos.EvaluatedPhone);
        Assert.True(phoneChangePos.CouponChanged);
        Assert.Equal(CouponProblem.AlreadyUsed, phoneChangePos.CouponChangeReason);
        Assert.True(phoneChangePos.RequiresConfirmation);

        // Verify neither completed orders nor customer1's UserAccount were mutated
        await using (var db = env.Database.CreateRetailContext())
        {
            var persistedGuest = await db.Orders.SingleAsync(o => o.Id == guestOrder.Id);
            Assert.Equal("01055551111", persistedGuest.PhoneNumber);
        }
        await using (var idDb = env.Database.CreateIdentityContext())
        {
            var acct = await idDb.UserAccounts.SingleAsync(a => a.Id == customer1Id);
            Assert.Equal("p05-cust1@example.test", acct.Email);
        }

        // 6. Concurrent PostgreSQL race on OncePerCustomer with 6 different spellings of the same guest phone -> strictly 1 succeeds, 5 fail AlreadyUsed!
        var racePhones = new[] { "01088881111", "+20 108 888 1111", "+20 0108 888 1111", "0020 108 888 1111", "0020 0108 888 1111", "010-8888-1111" };
        var raceResults = await Task.WhenAll(racePhones.Select(p => Task.Run(async () =>
        {
            var svc = env.Database.CreateRetailServices(env.Clock);
            try
            {
                await svc.CheckoutAsync(Checkout([StockLine(gpu.Id)], OrderFulfillment.Pickup, phone: p) with { CouponCode = "ONCE100" });
                return (Ok: true, Problem: (string?)null);
            }
            catch (RetailException ex) when (ex.StatusCode == 400 && ex.Errors?.TryGetValue("couponCode", out var errs) == true)
            {
                return (Ok: false, Problem: errs.FirstOrDefault());
            }
        })));
        Assert.Equal(1, raceResults.Count(r => r.Ok));
        Assert.Equal(5, raceResults.Count(r => !r.Ok && r.Problem == CouponProblem.AlreadyUsed));

        // 7. Failed sale (409 PRICE_CHANGED) leaves coupon unused -> immediate retry succeeds; cancelling order restores coupon use!
        using var failedSale = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Retry Guest", phone = "01088882222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "ONCE100",
            expectedSubtotal = 123m, // stale!
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.Conflict, failedSale.StatusCode);

        using var retryOk = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Retry Guest", phone = "01088882222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "ONCE100",
            expectedSubtotal = 900m,
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, retryOk.StatusCode);
        var retryOrder = (await retryOk.Content.ReadFromJsonAsync<CustomerOrderView>())!;

        // Cancel retryOrder -> coupon use returned -> same phone can redeem ONCE100 again!
        using var cancelRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{retryOrder.Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = 1L, notes = "Customer cancelled" });
        Assert.Equal(HttpStatusCode.OK, cancelRes.StatusCode);

        using var afterCancelRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Retry Guest", phone = "01088882222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            couponCode = "ONCE100",
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, afterCancelRes.StatusCode);
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 5. P05-DEC-05 — WithBoard 1:1 Rule, Partial Splits, Board Removal & Hierarchical Pricing Labels
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task P05_DEC_05_WithBoard_1_to_1_splits_uncovered_qty_blocks_checkout_and_hierarchical_labels_never_alter_rules()
    {
        await using var env = await Env.StartAsync(fixture);
        var (_, adminEmail) = await env.CreateUserAsync("p05-d05-admin",
            "System.StoreSettings", "Catalog.ManageTaxonomy", "Purchasing.ReceiveGoods", "Inventory.StockAdjust", "Inventory.View", "Sales.CreatePOS");
        var (_, ownerEmail) = await env.CreateUserAsync("p05-d05-owner", "System.StoreSettings", "Catalog.ManageTaxonomy", "Inventory.StockAdjust");
        var admin = await env.SignInExistingAsync(adminEmail);
        var owner = await env.SignInExistingAsync(ownerEmail);

        // Setup Store-level price labels via Settings API (requires Step-Up!)
        var settingsStepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        var currentSettings = await owner.GetFromJsonAsync<StoreSettingsAdminView>("/api/v1/admin/storefront/settings");
        using var saveSalesSettings = await TestSignIn.SendJsonAsync(owner, HttpMethod.Put, "/api/v1/admin/storefront/settings/sales", new
        {
            value = new
            {
                reservationHours = currentSettings!.Sales.ReservationHours,
                reservationAutoRelease = currentSettings.Sales.ReservationAutoRelease,
                posMaxDiscountPercent = currentSettings.Sales.PosMaxDiscountPercent,
                requireSerialOrReasonOnDelivery = currentSettings.Sales.RequireSerialOrReasonOnDelivery,
                priceAloneLabelAr = "منفرد - المتجر",
                priceAloneLabelEn = "Store Alone",
                priceWithBoardLabelAr = "مع لوحة - المتجر",
                priceWithBoardLabelEn = "Store With Board",
                priceInBuildLabelAr = "داخل تجميعة - المتجر",
                priceInBuildLabelEn = "Store In Build"
            },
            rowVersion = currentSettings.RowVersion
        }, settingsStepUp);
        Assert.Equal(HttpStatusCode.OK, saveSalesSettings.StatusCode);

        // Setup Category hierarchy: Parent (Hardware) -> Child (CPUs, Alone=false at category level!), and Board category (BOARD)
        Guid parentCatId, cpuCatId, boardCatId, ramCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var tax = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            parentCatId = (await tax.SaveCategoryAsync(null, new CategoryInput(
                "Hardware Root", "d05-hw", null, null, null, 0, true, null, "HW",
                PriceLabels: new CategoryPriceLabels(AloneAr: "منفرد - القسم الرئيسي", WithBoardEn: "Parent Board Tier")))).Id;
            cpuCatId = (await tax.SaveCategoryAsync(null, new CategoryInput(
                "CPUs Child", "d05-cpus", parentCatId, null, null, 1, true, null, "CPU", ShowInBuilder: true,
                PriceOptions: new CategoryPriceOptions(Alone: false, WithBoard: true, InBuild: true),
                PriceLabels: new CategoryPriceLabels(WithBoardAr: "عرض المعالج مع البوردة")))).Id;
            boardCatId = (await tax.SaveCategoryAsync(null, new CategoryInput(
                "Motherboards", "d05-boards", null, null, null, 2, true, null, "BOARD", ShowInBuilder: true))).Id;
            ramCatId = (await tax.SaveCategoryAsync(null, new CategoryInput(
                "RAM", "d05-ram", null, null, null, 3, true, null, "RAM", ShowInBuilder: true))).Id;
        }

        // Items:
        // - cpuWithBoardOnly: inherits CPU category (Alone=false, WithBoard=true, InBuild=true). WithBoard=2800, Alone=3000.
        // - cpuDetached: product overrides category to ENABLE Alone=true AND custom Arabic/English labels! WithBoard=2500, Alone=2900.
        // - ram: Alone=1000, WithBoard=850 (both enabled).
        // - board: 1 unit available! Alone=2000.
        var cpuWithBoardOnly = await env.Retail.ReceiveItemAsync(new ReceiptLine("CPU BoardOnly", "New", 4, 1500m, 2600m, cpuCatId, WithBoardExtra: 200m, AloneExtra: 400m));
        var cpuDetached = await env.Retail.ReceiveItemAsync(new ReceiptLine("CPU Detached", "New", 4, 1500m, 2300m, cpuCatId, WithBoardExtra: 200m, AloneExtra: 600m));
        var ram = await env.Retail.ReceiveItemAsync(new ReceiptLine("DDR5 Kit", "New", 5, 500m, 800m, ramCatId, WithBoardExtra: 50m, AloneExtra: 200m));
        var board = await env.Retail.ReceiveItemAsync(new ReceiptLine("B650 Board", "New", 1, 1200m, 2000m, boardCatId));
        await env.Retail.PublishAsync(cpuWithBoardOnly);
        await env.Retail.PublishAsync(cpuDetached);
        await env.Retail.PublishAsync(ram);
        await env.Retail.PublishAsync(board);

        // Detach cpuDetached from category (Alone=true!) and customize its WithBoard label via HTTP admin PUT!
        var detachedAdmin = await admin.GetFromJsonAsync<StockItemAdminView>($"/api/v1/admin/retail/stock-items/{cpuDetached.Id}");
        Assert.True(detachedAdmin!.PriceOptionsInherited);
        Assert.False(detachedAdmin.EffectivePriceOptions!.Alone); // inherited from cpuCatId!
        Assert.Equal(PriceConfigSource.Category, detachedAdmin.PriceLabelsSource);
        Assert.Equal("عرض المعالج مع البوردة", detachedAdmin.EffectivePriceLabels!.WithBoardAr);
        Assert.Equal("Parent Board Tier", detachedAdmin.EffectivePriceLabels.WithBoardEn);
        Assert.Equal("منفرد - القسم الرئيسي", detachedAdmin.EffectivePriceLabels.AloneAr);
        Assert.Equal("Store In Build", detachedAdmin.EffectivePriceLabels.InBuildEn);

        using var updateDetachedRes = await TestSignIn.SendJsonAsync(admin, HttpMethod.Put, $"/api/v1/admin/retail/stock-items/{cpuDetached.Id}", new
        {
            modelName = detachedAdmin.ModelName,
            categoryId = detachedAdmin.CategoryId,
            brandId = detachedAdmin.BrandId,
            productId = detachedAdmin.ProductId,
            price = detachedAdmin.Price,
            withBoardExtra = detachedAdmin.WithBoardExtra,
            aloneExtra = detachedAdmin.AloneExtra,
            warrantyLabel = detachedAdmin.WarrantyLabel,
            hasBox = detachedAdmin.HasBox,
            isHidden = detachedAdmin.IsHidden,
            internalNote = detachedAdmin.InternalNote,
            specs = detachedAdmin.Specs,
            rowVersion = detachedAdmin.RowVersion,
            priceOptions = new { alone = true, withBoard = true, inBuild = true },
            priceLabels = new { withBoardAr = "تسمية مخصصة للمنتج", withBoardEn = "Custom Product Label" }
        });
        Assert.Equal(HttpStatusCode.OK, updateDetachedRes.StatusCode);
        var updatedDetached = (await updateDetachedRes.Content.ReadFromJsonAsync<StockItemAdminView>())!;
        Assert.False(updatedDetached.PriceOptionsInherited);
        Assert.True(updatedDetached.EffectivePriceOptions!.Alone); // Product detached and overrode Category!
        Assert.Equal(PriceConfigSource.Item, updatedDetached.PriceLabelsSource);
        Assert.Equal("تسمية مخصصة للمنتج", updatedDetached.EffectivePriceLabels!.WithBoardAr);
        Assert.Equal("عرض المعالج مع البوردة", updatedDetached.InheritedPriceLabels!.WithBoardAr); // Inherited preserved!
        Assert.Equal("منفرد - القسم الرئيسي", updatedDetached.EffectivePriceLabels.AloneAr); // Unspecified fields still inherit!

        // Verify labels & options appear consistently in Catalog, Details, Cart, and PC Builder, AND apply to newly restocked units!
        await env.Retail.StockItems.RestockAsync(cpuDetached.Id, new RestockRequest(2, 1500m, "Extra Lot"));
        var storeDetail = await env.Anonymous.GetFromJsonAsync<StoreItemDetail>($"/api/v1/store/items/{cpuDetached.Code}");
        Assert.Contains(OrderPriceOption.Alone, storeDetail!.PriceOptions);
        Assert.Equal("تسمية مخصصة للمنتج", storeDetail.PriceLabels!.WithBoardAr);
        Assert.Equal("Custom Product Label", storeDetail.PriceLabels.WithBoardEn);
        Assert.Equal(6, storeDetail.Available);

        var cards = await env.Anonymous.GetFromJsonAsync<IReadOnlyList<StoreItemCard>>($"/api/v1/store/items/cards?code={cpuDetached.Code}");
        Assert.Equal("تسمية مخصصة للمنتج", Assert.Single(cards!).PriceLabels!.WithBoardAr);

        using var builderOptRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/options", new { slot = "CPU" });
        Assert.Equal(HttpStatusCode.OK, builderOptRes.StatusCode);
        var builderPage = (await builderOptRes.Content.ReadFromJsonAsync<JsonElement>());
        var builderCpu = builderPage.GetProperty("items").EnumerateArray()
            .Select(x => x.GetProperty("item"))
            .Single(x => x.GetProperty("code").GetString() == cpuDetached.Code);
        Assert.Equal("تسمية مخصصة للمنتج", builderCpu.GetProperty("priceLabels").GetProperty("withBoardAr").GetString());

        // 1. Renaming the WithBoard label MUST NOT weaken the 1:1 WithBoard commercial rule!
        // Checkout cpuDetached WithBoard WITHOUT a motherboard -> 400 WITH_BOARD_CONDITION_LOST!
        using var noBoardCheckout = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "No Board", phone = "01099991111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            items = new[] { new { code = cpuDetached.Code, quantity = 1, priceOption = OrderPriceOption.WithBoard } }
        });
        Assert.Equal(HttpStatusCode.BadRequest, noBoardCheckout.StatusCode);
        var noBoardErr = await noBoardCheckout.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("WITH_BOARD_CONDITION_LOST", noBoardErr.GetProperty("code").GetString());
        Assert.Equal(1, noBoardErr.GetProperty("requiredBoards").GetInt32());
        Assert.Equal(0, noBoardErr.GetProperty("availableBoards").GetInt32());

        // Quote also enforces 1:1 WithBoard!
        using var badQuoteRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/quote",
            new { items = new[] { new { code = cpuDetached.Code, quantity = 1, priceOption = OrderPriceOption.WithBoard } } });
        Assert.Equal(HttpStatusCode.BadRequest, badQuoteRes.StatusCode);

        // 2. Partial split in Cart: 3x RAM (WithBoard) + 1 Board -> splits into 1x WithBoard (850) + 2x Alone (1000) with WithBoardConditionLost!
        using var splitCartRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new object[]
            {
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = ram.Code, quantity = 3, priceOption = OrderPriceOption.WithBoard, expectedUnitPrice = 850m }
            }
        });
        var splitCart = (await splitCartRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.True(splitCart.WithBoardConditionLost);
        Assert.Equal(1, splitCart.QualifyingBoardCount);
        Assert.True(splitCart.HasChanges);
        Assert.True(splitCart.RequiresCustomerConfirmation);
        var ramCovered = splitCart.Lines.Single(l => l.Code == ram.Code && l.PriceOption == OrderPriceOption.WithBoard);
        var ramUncovered = splitCart.Lines.Single(l => l.Code == ram.Code && l.PriceOption == OrderPriceOption.Alone);
        Assert.Equal((1, 850m), (ramCovered.Quantity, ramCovered.UnitPrice));
        Assert.Equal((2, 1000m), (ramUncovered.Quantity, ramUncovered.UnitPrice));
        Assert.Contains(CartChangeReason.WithBoardConditionLost, ramUncovered.Reasons);
        Assert.Contains(CartChangeReason.PriceChanged, ramUncovered.Reasons);
        Assert.Equal("مع لوحة - المتجر", ramCovered.PriceLabels!.WithBoardAr); // RAM inherits from Store!

        // 3. Duplicate lines trying to bypass 1:1 (1 Board + 2 separate WithBoard lines) -> checkout rejects 400 WITH_BOARD_CONDITION_LOST (required=2, available=1)
        using var dupLineCheckout = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Dup Lines", phone = "01099992222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            items = new[]
            {
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = ram.Code, quantity = 1, priceOption = OrderPriceOption.WithBoard },
                new { code = cpuDetached.Code, quantity = 1, priceOption = OrderPriceOption.WithBoard }
            }
        });
        Assert.Equal(HttpStatusCode.BadRequest, dupLineCheckout.StatusCode);
        var dupLineErr = await dupLineCheckout.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("WITH_BOARD_CONDITION_LOST", dupLineErr.GetProperty("code").GetString());
        Assert.Equal(2, dupLineErr.GetProperty("requiredBoards").GetInt32());
        Assert.Equal(1, dupLineErr.GetProperty("availableBoards").GetInt32());

        // 4. Exact 1:1 checkout (1 Board + 1 cpuDetached WithBoard) -> 200 OK!
        using var valid1To1 = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Valid 1:1", phone = "01099993333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            items = new[]
            {
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = cpuDetached.Code, quantity = 1, priceOption = OrderPriceOption.WithBoard }
            }
        });
        Assert.Equal(HttpStatusCode.OK, valid1To1.StatusCode);
        Assert.Equal(4500m, (await valid1To1.Content.ReadFromJsonAsync<CustomerOrderView>())!.Subtotal); // 2000 + 2500

        // 5. Board sells out (last 1 unit sold via POS) -> Cart removes WithBoard-only CPU with RemovedWithBoardOnly and reprices detached CPU to Alone!
        using var sellLastBoard = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Board Taker", phone = "01099994444", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = board.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.OK, sellLastBoard.StatusCode);

        using var afterBoardSoldOutRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new object[]
            {
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = cpuWithBoardOnly.Code, quantity = 1, priceOption = OrderPriceOption.WithBoard },
                new { code = cpuDetached.Code, quantity = 1, priceOption = OrderPriceOption.WithBoard, expectedUnitPrice = 2500m }
            }
        });
        var afterSoldOut = (await afterBoardSoldOutRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.True(afterSoldOut.WithBoardConditionLost);
        Assert.Equal(0, afterSoldOut.QualifyingBoardCount);
        Assert.Contains(afterSoldOut.RemovedLines, r => r.Code == board.Code && r.Reason == CartChangeReason.RemovedOutOfStock);
        Assert.Contains(afterSoldOut.RemovedLines, r => r.Code == cpuWithBoardOnly.Code && r.Reason == CartChangeReason.RemovedWithBoardOnly);
        var repricedDetached = Assert.Single(afterSoldOut.Lines);
        Assert.Equal((cpuDetached.Code, OrderPriceOption.Alone, 2900m, 2500m),
            (repricedDetached.Code, repricedDetached.PriceOption, repricedDetached.UnitPrice, repricedDetached.PreviousUnitPrice));
        Assert.Contains(CartChangeReason.WithBoardConditionLost, repricedDetached.Reasons);

        // 6. Explicit revert to inherited (priceOptions: null, priceLabels: null) cleanly restores Category inheritance!
        using var revertRes = await TestSignIn.SendJsonAsync(admin, HttpMethod.Put, $"/api/v1/admin/retail/stock-items/{cpuDetached.Id}", new
        {
            modelName = updatedDetached.ModelName,
            categoryId = updatedDetached.CategoryId,
            brandId = updatedDetached.BrandId,
            productId = updatedDetached.ProductId,
            price = updatedDetached.Price,
            withBoardExtra = updatedDetached.WithBoardExtra,
            aloneExtra = updatedDetached.AloneExtra,
            warrantyLabel = updatedDetached.WarrantyLabel,
            hasBox = updatedDetached.HasBox,
            isHidden = updatedDetached.IsHidden,
            internalNote = updatedDetached.InternalNote,
            specs = updatedDetached.Specs,
            rowVersion = updatedDetached.RowVersion + 1, // +1 from RestockAsync!
            priceOptions = (object?)null,
            priceLabels = (object?)null
        });
        Assert.Equal(HttpStatusCode.OK, revertRes.StatusCode);
        var reverted = (await revertRes.Content.ReadFromJsonAsync<StockItemAdminView>())!;
        Assert.True(reverted.PriceOptionsInherited);
        Assert.False(reverted.EffectivePriceOptions!.Alone);
        Assert.Null(reverted.PriceLabels);
        Assert.Equal(PriceConfigSource.Category, reverted.PriceLabelsSource);
        Assert.Equal("عرض المعالج مع البوردة", reverted.EffectivePriceLabels!.WithBoardAr);
    }
}
