using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using HardwareStore.Common.Infrastructure.Audit;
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
using static HardwareStore.Api.Tests.RetailReceipts;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Independent QA verification suite for Phase 05 (Migrations Fresh+Upgrade, Package 1 Pricing &amp; Offers,
/// Package 2 Below-Cost Governance &amp; Isolation). Written independently without relying on prior test assertions
/// or modifying production code or existing tests. Includes executable defect reproducers (P05-QA-01, P05-QA-02, P05-QA-03).
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase05IndependentCoreQaTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string BeforeIdentityM71 = "20261213141000_M70_TesterRole";
    private const string BeforeStorefrontM77 = "20261218140000_M76_StorefrontCustomizerAndBanners";
    private const string BeforeRetailM82 = "20261219150001_M81_OrderComponentSerialSnapshots";

    private sealed class SimpleRetailContextFactory(string connectionString) : IDbContextFactory<RetailDbContext>
    {
        public RetailDbContext CreateDbContext() =>
            new(new DbContextOptionsBuilder<RetailDbContext>().UseNpgsql(connectionString).Options);
    }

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
            // Keep audited DbContext factories wired identically to production so business audit_entries are genuinely verified!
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
            var setupActor = await EmailCodeSignInTests.CreateAccountAsync(Database, "qa05-core-setup@example.test",
                verified: true, active: true, roleCode: "qa05-core-setup-role", "System.StoreSettings");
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
            if (previousCode is not null) Clock.Advance(TimeSpan.FromSeconds(65));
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

    private static async Task<OwnerBootstrapDatabase> CreateEmptyDatabaseAsync(OwnerBootstrapPostgreSqlFixture fixture, string prefix)
    {
        var dbName = $"{prefix}_{Guid.NewGuid():N}";
        await using (var admin = new NpgsqlConnection(fixture.ConnectionString))
        {
            await admin.OpenAsync();
            await using var cmd = admin.CreateCommand();
            cmd.CommandText = $"CREATE DATABASE \"{dbName}\"";
            await cmd.ExecuteNonQueryAsync();
        }

        var connStr = new NpgsqlConnectionStringBuilder(fixture.ConnectionString) { Database = dbName }.ConnectionString;
        await using (var roles = new NpgsqlConnection(connStr))
        {
            await roles.OpenAsync();
            foreach (var role in new[] { "hardware_store_audit_owner", "hardware_store_app", "hardware_store_audit_writer" })
            {
                await using var exists = roles.CreateCommand();
                exists.CommandText = "SELECT 1 FROM pg_roles WHERE rolname = @name";
                exists.Parameters.AddWithValue("name", role);
                if (await exists.ExecuteScalarAsync() is null)
                {
                    await using var create = roles.CreateCommand();
                    create.CommandText = $"CREATE ROLE \"{role}\"";
                    await create.ExecuteNonQueryAsync();
                }
            }
        }
        return new OwnerBootstrapDatabase(connStr);
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 0. Independent Migrations Verification (Fresh DB + Synthetic Legacy Upgrade)
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Independent_Migrations_fresh_and_upgrade_M71_M77_M82_M83_preserve_legacy_data_and_seed_owner_only_permission()
    {
        // --- A. Fresh database: all 7 modules migrate cleanly with zero pending model changes ---
        var freshDb = await CreateEmptyDatabaseAsync(fixture, "qa05_fresh");
        await using (var id = freshDb.CreateIdentityContext())
        {
            await id.Database.MigrateAsync();
            Assert.False(id.Database.HasPendingModelChanges());
            Assert.True(await id.Permissions.AnyAsync(p => p.Code == "Sales.ApproveBelowCostOffer"));
            // Before Owner bootstrap, no pre-seeded non-Owner role (Cashier/Tester) has Sales.ApproveBelowCostOffer
            Assert.False(await id.RolePermissions.AnyAsync(rp => rp.Permission.Code == "Sales.ApproveBelowCostOffer" && rp.Role.Code != "Owner"));
        }
        await using (var audit = freshDb.CreateAuditContext()) { await audit.Database.MigrateAsync(); Assert.False(audit.Database.HasPendingModelChanges()); }
        await using (var cat = freshDb.CreateCatalogContext()) { await cat.Database.MigrateAsync(); Assert.False(cat.Database.HasPendingModelChanges()); }
        await using (var sf = freshDb.CreateStorefrontContext()) { await sf.Database.MigrateAsync(); Assert.False(sf.Database.HasPendingModelChanges()); }
        await using (var pur = freshDb.CreatePurchasingContext()) { await pur.Database.MigrateAsync(); Assert.False(pur.Database.HasPendingModelChanges()); }
        await using (var rt = freshDb.CreateRetailContext()) { await rt.Database.MigrateAsync(); Assert.False(rt.Database.HasPendingModelChanges()); }
        await using (var pcb = freshDb.CreatePcBuilderContext()) { await pcb.Database.MigrateAsync(); Assert.False(pcb.Database.HasPendingModelChanges()); }

        // --- B. Upgrade database from pre-Phase05 (M70 Identity, M76 Storefront, M81 Retail) with rich legacy rows ---
        var upgDb = await CreateEmptyDatabaseAsync(fixture, "qa05_upgrade");
        await using (var idBefore = upgDb.CreateIdentityContext())
            await idBefore.GetService<IMigrator>().MigrateAsync(BeforeIdentityM71);
        await using (var auditBefore = upgDb.CreateAuditContext())
            await auditBefore.Database.MigrateAsync();
        await using (var catBefore = upgDb.CreateCatalogContext())
            await catBefore.Database.MigrateAsync();
        await using (var sfBefore = upgDb.CreateStorefrontContext())
            await sfBefore.GetService<IMigrator>().MigrateAsync(BeforeStorefrontM77);
        await using (var purBefore = upgDb.CreatePurchasingContext())
            await purBefore.Database.MigrateAsync();
        await using (var rtBefore = upgDb.CreateRetailContext())
            await rtBefore.GetService<IMigrator>().MigrateAsync(BeforeRetailM82);
        await using (var pcbBefore = upgDb.CreatePcBuilderContext())
            await pcbBefore.Database.MigrateAsync();

        var ownerRoleId = Guid.CreateVersion7();
        var customRoleId = Guid.CreateVersion7();
        var legacyDraftOfferId = Guid.CreateVersion7();
        var legacyPublishedOfferId = Guid.CreateVersion7();
        var legacyOfferItemId = Guid.CreateVersion7();
        var legacyCouponId = Guid.CreateVersion7();
        var legacyStockId = Guid.CreateVersion7();
        var legacyUnitId = Guid.CreateVersion7();
        var legacyOrderId = Guid.CreateVersion7();
        var legacyOrderItemId = Guid.CreateVersion7();
        var legacyInvoiceToken = "qa05-legacy-m81-invoice-token";

        await using (var conn = new NpgsqlConnection(upgDb.ConnectionString))
        {
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO roles (id, code, name)
                VALUES (@ownerRole, 'Owner', 'Owner'), (@customRole, 'StoreManager', 'Store Manager')
                ON CONFLICT DO NOTHING;

                INSERT INTO offers (id, title_ar, title_en, starts_at_utc, status, priority, created_at_utc, updated_at_utc, row_version)
                VALUES
                    (@draftOffer, 'عرض مسودة قديم', 'Legacy Draft Offer', now(), 'Draft', 0, now(), now(), 1),
                    (@pubOffer, 'عرض منشور قديم', 'Legacy Published Offer', now() - interval '1 hour', 'Published', 5, now(), now(), 1);

                INSERT INTO offer_items (id, offer_id, product_id, item_kind, discount_type, discount_value, offer_price, sort_order)
                VALUES (@offerItem, @pubOffer, @stockId, 'StockItem', 'FixedPrice', 900.00, 900.00, 0);

                INSERT INTO coupons (id, code, source_name, discount_kind, discount_value, once_per_customer, is_active, created_at_utc, updated_at_utc, row_version)
                VALUES (@couponId, 'LEGACY20', 'Legacy Ad', 'Percent', 20.00, true, true, now(), now(), 1);

                INSERT INTO stock_items (id, code, slug, condition, model_name, model_key, price, is_hidden, has_box, excluded_from_stock_value, specs, photos, created_at_utc, updated_at_utc, row_version)
                VALUES (@stockId, 'MA-7701', 'legacy-upg-gpu', 'New', 'Legacy Upgrade GPU', 'legacyupggpu', 1000.00, false, true, false, '{}'::jsonb, '[]'::jsonb, now(), now(), 1);

                INSERT INTO inventory_units (id, stock_item_id, name, condition, acquisition_cost, status, received_at_utc, created_at_utc, row_version)
                VALUES (@unitId, @stockId, 'Legacy Upgrade GPU', 'New', 650.00, 'Sold', now(), now(), 1);

                INSERT INTO store_orders (id, reference, tracking_token, channel, customer_name, phone_number, phone_has_whatsapp, fulfillment_method, status, payment_status, payment_method, payment_required, subtotal, coupon_discount, delivery_fee, total, upfront_amount, deposit_amount, paid_amount, refunded_amount, is_blacklisted, reservation_auto_release, created_at_utc, updated_at_utc, row_version)
                VALUES (@orderId, 'MAS-20261219-770001', 'qa05-legacy-track', 'Online', 'Legacy Customer', '01012340000', true, 'Pickup', 'Delivered', 'Paid', 'Cash', false, 950.00, 50.00, 0.00, 950.00, 0.00, 0.00, 950.00, 0.00, false, false, now(), now(), 1);

                INSERT INTO order_items (id, order_id, stock_item_id, unit_id, name, code, quantity, unit_price, line_total, discount_amount, direct_expense_amount, unit_cost_snapshot, net_profit)
                VALUES (@orderItemId, @orderId, @stockId, @unitId, 'Legacy Upgrade GPU', 'MA-7701', 1, 1000.00, 1000.00, 50.00, 0.00, 650.00, 300.00);

                INSERT INTO order_item_components (id, order_item_id, unit_id, allocation_percent, revenue_amount, discount_amount, direct_expense_amount, cost_amount, net_profit)
                VALUES (gen_random_uuid(), @orderItemId, @unitId, 100.00, 1000.00, 50.00, 0.00, 650.00, 300.00);

                INSERT INTO invoices (id, order_id, number, year, sequence, access_token, issued_at_utc, created_at_utc)
                VALUES (gen_random_uuid(), @orderId, 'INV-2026-7701', 2026, 7701, @invTok, now(), now());
                """;
            cmd.Parameters.AddWithValue("ownerRole", ownerRoleId);
            cmd.Parameters.AddWithValue("customRole", customRoleId);
            cmd.Parameters.AddWithValue("draftOffer", legacyDraftOfferId);
            cmd.Parameters.AddWithValue("pubOffer", legacyPublishedOfferId);
            cmd.Parameters.AddWithValue("offerItem", legacyOfferItemId);
            cmd.Parameters.AddWithValue("couponId", legacyCouponId);
            cmd.Parameters.AddWithValue("stockId", legacyStockId);
            cmd.Parameters.AddWithValue("unitId", legacyUnitId);
            cmd.Parameters.AddWithValue("orderId", legacyOrderId);
            cmd.Parameters.AddWithValue("orderItemId", legacyOrderItemId);
            cmd.Parameters.AddWithValue("invTok", legacyInvoiceToken);
            await cmd.ExecuteNonQueryAsync();
        }

        // Migrate forward across M71, M77, M82, M83
        await using (var idAfter = upgDb.CreateIdentityContext())
        {
            await idAfter.Database.MigrateAsync();
            Assert.False(idAfter.Database.HasPendingModelChanges());
            Assert.True(await idAfter.RolePermissions.AnyAsync(rp => rp.Permission.Code == "Sales.ApproveBelowCostOffer" && rp.Role.Code == "Owner"));
            Assert.False(await idAfter.RolePermissions.AnyAsync(rp => rp.Permission.Code == "Sales.ApproveBelowCostOffer" && rp.Role.Code == "StoreManager"));
            Assert.False(await idAfter.RolePermissions.AnyAsync(rp => rp.Permission.Code == "Sales.ApproveBelowCostOffer" && rp.Role.Code != "Owner"));
        }

        await using (var sfAfter = upgDb.CreateStorefrontContext())
        {
            await sfAfter.Database.MigrateAsync();
            Assert.False(sfAfter.Database.HasPendingModelChanges());
            var draft = await sfAfter.Offers.SingleAsync(o => o.Id == legacyDraftOfferId);
            var published = await sfAfter.Offers.Include(o => o.Items).SingleAsync(o => o.Id == legacyPublishedOfferId);
            Assert.Equal(OfferStatus.Draft, draft.Status);
            Assert.False(draft.BelowCostApproved);
            Assert.Equal(OfferStatus.Published, published.Status);
            Assert.False(published.BelowCostApproved);
            Assert.False(Assert.Single(published.Items).AllowBelowCost);
            Assert.Null(Assert.Single(published.Items).ApprovedUnitIdsJson);
        }

        await using (var rtAfter = upgDb.CreateRetailContext())
        {
            await rtAfter.Database.MigrateAsync();
            Assert.False(rtAfter.Database.HasPendingModelChanges());
            var coupon = await rtAfter.Coupons.SingleAsync(c => c.Id == legacyCouponId);
            Assert.False(coupon.AllowWithOffers);
            var stock = await rtAfter.StockItems.SingleAsync(s => s.Id == legacyStockId);
            Assert.Null(stock.PriceLabels);
            var orderItem = await rtAfter.OrderItems.SingleAsync(i => i.Id == legacyOrderItemId);
            Assert.Null(orderItem.OfferId);
            Assert.Null(orderItem.OfferUnitPrice);
            Assert.Null(orderItem.OfferDiscountAmount);
            Assert.Null(orderItem.OriginalUnitPrice);
            Assert.Null(orderItem.OfferTitleArSnapshot);
            Assert.Null(orderItem.OfferTitleEnSnapshot);
        }

        var invoices = new InvoiceService(new SimpleRetailContextFactory(upgDb.ConnectionString), TimeProvider.System);
        var legacyInvoice = await invoices.GetByTokenAsync(legacyInvoiceToken);
        var invLine = Assert.Single(legacyInvoice.Lines);
        Assert.Null(invLine.OfferId);
        Assert.Null(invLine.OfferUnitPrice);
        Assert.Null(invLine.OfferDiscountAmount);
        Assert.Null(invLine.OriginalUnitPrice);
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 1. Package 1 — Pricing & Offers Parity, POS manual==shown, Time Boundaries, Snapshots
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Independent_Pkg1_Pricing_and_offers_cross_surface_parity_POS_manual_equal_shown_time_boundaries_and_snapshot_immutability()
    {
        await using var env = await Env.StartAsync(fixture);
        var (_, adminEmail) = await env.CreateUserAsync("qa05-p1-admin",
            "System.StoreSettings", "Sales.ApproveOrder", "Sales.ViewOrders", "Inventory.ViewCosts", "Sales.ViewCustomerContact");
        var (_, cashierEmail) = await env.CreateUserAsync("qa05-p1-cashier", "Sales.CreatePOS", "Sales.ViewCustomerContact");
        var admin = await env.SignInExistingAsync(adminEmail);
        var cashier = await env.SignInExistingAsync(cashierEmail);

        Guid cpuCatId, boardCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var tax = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            cpuCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("QA CPUs", "qa05-p1-cpus", null, null, null, 0, true, null, "CPU", ShowInBuilder: true))).Id;
            boardCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("QA Boards", "qa05-p1-boards", null, null, null, 1, true, null, "BOARD", ShowInBuilder: true))).Id;
        }

        // CPU: cost 500, InBuild 950, Alone 1000. Board: cost 600, InBuild 1200, Alone 1200.
        var cpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("QA Parity CPU", "New", 10, 500m, 950m, cpuCatId, AloneExtra: 50m));
        var board = await env.Retail.ReceiveItemAsync(new ReceiptLine("QA Parity Board", "New", 5, 600m, 1200m, boardCatId));
        await env.Retail.PublishAsync(cpu);
        await env.Retail.PublishAsync(board);

        // Scheduled offer starting in +10 min, ending in +40 min: 700 EGP (30% off Alone, 26.3% off InBuild)
        var t0 = env.Clock.GetUtcNow();
        var startsAt = t0.AddMinutes(10);
        var endsAt = t0.AddMinutes(40);
        using var createOffer = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض توقيت دقيق",
            titleEn = "Exact Boundary Offer",
            startsAtUtc = startsAt,
            endsAtUtc = endsAt,
            priority = 10,
            items = new[] { new { productId = cpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 700m } }
        });
        Assert.Equal(HttpStatusCode.OK, createOffer.StatusCode);
        var offer = (await createOffer.Content.ReadFromJsonAsync<OfferView>())!;
        using var pubRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion });
        Assert.Equal(HttpStatusCode.OK, pubRes.StatusCode);
        var published = (await pubRes.Content.ReadFromJsonAsync<OfferView>())!;

        // 1. Time boundary: StartsAt - 1s -> offer is NOT active (both live Cart and public Catalog)!
        env.Clock.Advance(startsAt.AddSeconds(-1) - env.Clock.GetUtcNow());
        var beforeStart = await env.Anonymous.GetFromJsonAsync<StoreItemDetail>($"/api/v1/store/items/{cpu.Code}");
        Assert.Null(beforeStart!.OfferPrice);
        using (var cartBeforeStart = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new { lines = new[] { new { code = cpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } } }))
            Assert.Null(Assert.Single((await cartBeforeStart.Content.ReadFromJsonAsync<CartEvaluationView>())!.Lines).OfferUnitPrice);

        // 2. Time boundary: exact == StartsAt -> offer IS active immediately on live endpoints and after ScheduledChangesJob publishes cache invalidation!
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        using (var cartAtStart = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new { lines = new[] { new { code = cpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } } }))
            Assert.Equal(700m, Assert.Single((await cartAtStart.Content.ReadFromJsonAsync<CartEvaluationView>())!.Lines).OfferUnitPrice);
        env.Factory.Services.GetRequiredService<StoreChanges>().Publish(StoreChanges.Area.Catalog | StoreChanges.Area.Content);
        var atStart = await env.Anonymous.GetFromJsonAsync<StoreItemDetail>($"/api/v1/store/items/{cpu.Code}");
        Assert.Equal(700m, atStart!.OfferPrice);

        // 3. Verify 100% parity across Catalog list, Cards, Detail, Builder (/options, /check, /quote), Cart, Store Quote, Online Checkout, POS Preview!
        var catalogJson = await env.Anonymous.GetFromJsonAsync<JsonElement>($"/api/v1/store/items?search={cpu.Code}");
        var catalogItem = Assert.Single(catalogJson.GetProperty("items").EnumerateArray(), x => x.GetProperty("code").GetString() == cpu.Code);
        Assert.Equal(700m, catalogItem.GetProperty("offerPrice").GetDecimal());

        var cards = await env.Anonymous.GetFromJsonAsync<IReadOnlyList<StoreItemCard>>($"/api/v1/store/items/cards?code={cpu.Code}");
        Assert.Equal(700m, Assert.Single(cards!).OfferPrice);

        using var bOptRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/options", new { slot = "CPU", parts = new[] { new { code = board.Code, quantity = 1 } } });
        var bOpt = (await bOptRes.Content.ReadFromJsonAsync<PagedResult<BuilderOptionView>>())!;
        Assert.Equal(700m, Assert.Single(bOpt.Items, i => i.Item.Code == cpu.Code).Item.OfferPrice);

        object[] buildParts = [new { code = cpu.Code, quantity = 1 }, new { code = board.Code, quantity = 1 }];
        using var bCheckRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new { parts = buildParts });
        var bCheck = (await bCheckRes.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.Equal(1900m, bCheck.Total); // 700 + 1200

        using var bQuoteRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/quote", new { name = "Parity Rig", parts = buildParts });
        Assert.Equal(1900m, (await bQuoteRes.Content.ReadFromJsonAsync<QuoteDocument>())!.Quote.Total);

        using var cartRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = cpu.Code, quantity = 3, priceOption = OrderPriceOption.Alone } }
        });
        var cart = (await cartRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(2100m, cart.Subtotal); // 700 * 3
        Assert.Equal((700m, 900m, offer.Id), (Assert.Single(cart.Lines).OfferUnitPrice, Assert.Single(cart.Lines).OfferDiscountAmount, Assert.Single(cart.Lines).OfferId));

        using var storeQuoteRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/quote", new
        {
            items = new[] { new { code = cpu.Code, quantity = 3, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(2100m, (await storeQuoteRes.Content.ReadFromJsonAsync<QuoteDocument>())!.Quote.Total);

        // 4. POS critical test: salePrice = null (auto-applies offer 700) vs explicit salePrice == shownPrice (1000 -> DISABLES offer!)
        using var posAutoPrevRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview", new
        {
            customer = new { name = "Auto Offer", phone = "01021001111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = cpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        var posAutoPrev = (await posAutoPrevRes.Content.ReadFromJsonAsync<PosPreview>())!;
        Assert.Equal((700m, 300m, 0m), (posAutoPrev.Subtotal, posAutoPrev.OfferDiscountTotal, posAutoPrev.StaffDiscount));
        Assert.Equal(offer.Id, Assert.Single(posAutoPrev.Lines).OfferId);

        using var posManualEqualShownRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Manual Equal Shown", phone = "01021002222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = cpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone, salePrice = 1000m } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.OK, posManualEqualShownRes.StatusCode);
        var manualEqualOrder = (await posManualEqualShownRes.Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(1000m, manualEqualOrder.Subtotal);
        var manualEqualLine = Assert.Single(manualEqualOrder.Items);
        Assert.Null(manualEqualLine.OfferId);
        Assert.Null(manualEqualLine.OfferUnitPrice);
        Assert.Null(manualEqualLine.OfferDiscountAmount);
        Assert.Equal(0m, manualEqualLine.DiscountAmount);

        // 5. Place online order (qty 2) at EndsAt - 1s -> offer still active!
        env.Clock.Advance(endsAt.AddSeconds(-1) - env.Clock.GetUtcNow());
        using var orderRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Boundary Buyer", phone = "01021003333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            expectedSubtotal = 1400m,
            items = new[] { new { code = cpu.Code, quantity = 2, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, orderRes.StatusCode);
        var placedOrder = (await orderRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(1400m, placedOrder.Subtotal);
        var placedLine = Assert.Single(placedOrder.Items);
        Assert.Equal((1000m, 700m, 600m, offer.Id, "عرض توقيت دقيق"),
            (placedLine.OriginalUnitPrice, placedLine.OfferUnitPrice, placedLine.OfferDiscountAmount, placedLine.OfferId, placedLine.OfferTitleAr));

        // Deliver order so invoice is issued
        using var conf = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{placedOrder.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = 1L });
        var confOrder = (await conf.Content.ReadFromJsonAsync<OrderView>())!;
        using var prep = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{placedOrder.Id}/status", new { status = OrderStatus.Preparing, rowVersion = confOrder.RowVersion });
        var prepOrder = (await prep.Content.ReadFromJsonAsync<OrderView>())!;
        using var deliv = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{placedOrder.Id}/status", new { status = OrderStatus.Delivered, rowVersion = prepOrder.RowVersion });
        Assert.Equal(HttpStatusCode.OK, deliv.StatusCode);

        // 6. Time boundary: exact == EndsAt -> offer is INACTIVE immediately (exclusive upper bound)!
        env.Clock.Advance(TimeSpan.FromSeconds(1));
        using (var cartAtEnd = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new { lines = new[] { new { code = cpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } } }))
            Assert.Null(Assert.Single((await cartAtEnd.Content.ReadFromJsonAsync<CartEvaluationView>())!.Lines).OfferUnitPrice);
        env.Factory.Services.GetRequiredService<StoreChanges>().Publish(StoreChanges.Area.Catalog | StoreChanges.Area.Content);
        var atEnd = await env.Anonymous.GetFromJsonAsync<StoreItemDetail>($"/api/v1/store/items/{cpu.Code}");
        Assert.Null(atEnd!.OfferPrice);

        // 7. Unpublish, edit price & title, and cancel the offer -> Order, Tracking, and Invoice snapshots stay 100% immutable!
        using var unpub = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{published.Id}/unpublish", new { rowVersion = published.RowVersion });
        var unpubOffer = (await unpub.Content.ReadFromJsonAsync<OfferView>())!;
        using var editOffer = await TestSignIn.SendJsonAsync(admin, HttpMethod.Put, $"/api/v1/admin/content/offers/{unpubOffer.Id}", new
        {
            titleAr = "عنوان معدل بعد البيع",
            titleEn = "Mutated After Sale",
            startsAtUtc = startsAt,
            endsAtUtc = endsAt.AddHours(5),
            priority = 10,
            rowVersion = unpubOffer.RowVersion,
            items = new[] { new { productId = cpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 850m } }
        });
        var editedOffer = (await editOffer.Content.ReadFromJsonAsync<OfferView>())!;
        using var cancelOffer = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{editedOffer.Id}/cancel", new { rowVersion = editedOffer.RowVersion });
        Assert.Equal(HttpStatusCode.OK, cancelOffer.StatusCode);

        var adminDetail = await admin.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{placedOrder.Id}");
        var adminLine = Assert.Single(adminDetail!.Order.Items);
        Assert.Equal((1000m, 700m, 600m, offer.Id, "عرض توقيت دقيق", "Exact Boundary Offer"),
            (adminLine.OriginalUnitPrice, adminLine.OfferUnitPrice, adminLine.OfferDiscountAmount, adminLine.OfferId, adminLine.OfferTitleAr, adminLine.OfferTitleEn));

        var invDoc = await admin.GetFromJsonAsync<InvoiceDocument>($"/api/v1/admin/retail/orders/{placedOrder.Id}/invoice");
        var invLine = Assert.Single(invDoc!.Invoice.Lines);
        Assert.Equal((1000m, 700m, 600m, offer.Id, "عرض توقيت دقيق"),
            (invLine.OriginalUnitPrice, invLine.OfferUnitPrice, invLine.OfferDiscountAmount, invLine.OfferId, invLine.OfferTitleAr));

        var tracking = await env.Anonymous.GetFromJsonAsync<TrackingView>($"/api/v1/track/{placedOrder.TrackingToken}");
        Assert.Equal(1400m, tracking!.Total);
        Assert.Equal(2, Assert.Single(tracking.Items).Quantity);
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // DEFECT REPRODUCER P05-QA-03: Builder /check diverges from Cart/Quote on qty > 1 mixed-cost offer
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Defect_P05_QA_03_builder_check_multi_unit_total_must_match_cart_and_quote_when_second_unit_is_unapproved_or_above_offer_cost()
    {
        await using var env = await Env.StartAsync(fixture);
        var (admin, _, _) = await env.SignedInAsync("qa05-d03-admin", "System.StoreSettings", "Inventory.ViewCosts");

        Guid ramCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var tax = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            ramCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("QA RAM", "qa05-d03-ram", null, null, null, 0, true, null, "RAM", ShowInBuilder: true))).Id;
        }

        // Unit 1 cost = 800, Unit 2 cost = 950; regular price = 1200; normal offer = 900.
        // Wait: CreateOffer checks MaxCost (950 > 900) so let's receive Unit 1 (cost 800) first, publish offer 900, THEN restock Unit 2 (cost 950)!
        var ram = await env.Retail.ReceiveItemAsync(new ReceiptLine("Mixed Cost RAM", "New", 1, 800m, 1200m, ramCatId));
        await env.Retail.PublishAsync(ram);

        var now = env.Clock.GetUtcNow();
        using var createOffer = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض رام",
            titleEn = "RAM Offer",
            startsAtUtc = now.AddMinutes(-5),
            endsAtUtc = now.AddHours(2),
            priority = 10,
            items = new[] { new { productId = ram.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        var offer = (await createOffer.Content.ReadFromJsonAsync<OfferView>())!;
        using var pub = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion });
        Assert.Equal(HttpStatusCode.OK, pub.StatusCode);

        // Restock second unit at cost 950 (ABOVE offer 900!)
        await env.Retail.StockItems.RestockAsync(ram.Id, new RestockRequest(1, 950m, "Higher Cost Batch"));

        // Cart & Quote correctly evaluate qty=2 across FIFO units [800, 950] -> reject offer 900 -> total = 2400!
        using var cartRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new[] { new { code = ram.Code, quantity = 2, priceOption = OrderPriceOption.Alone } }
        });
        var cart = (await cartRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(2400m, cart.Subtotal);

        using var quoteRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/quote", new
        {
            name = "Qty 2 RAM",
            parts = new[] { new { code = ram.Code, quantity = 2 } }
        });
        var quote = (await quoteRes.Content.ReadFromJsonAsync<QuoteDocument>())!;
        Assert.Equal(2400m, quote.Quote.Total);

        // PC Builder /check MUST agree with /builder/quote and /store/cart/evaluate (2400, NOT 1800)!
        using var checkRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new
        {
            parts = new[] { new { code = ram.Code, quantity = 2 } }
        });
        var check = (await checkRes.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.Equal(cart.Subtotal, check.Total);
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // 2. Package 2 — Below-Cost Governance, OwnerOnly Role Block, Stays Draft, Dual Audit, Partner Impact
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Independent_Pkg2_Below_cost_governance_owner_only_role_block_approval_stays_draft_dual_audit_and_partner_impact()
    {
        await using var env = await Env.StartAsync(fixture);
        var (ownerId, ownerEmail) = await env.CreateUserAsync("qa05-p2-owner",
            "System.StoreSettings", "System.ManageUsers", "Inventory.ViewCosts", "Sales.ApproveBelowCostOffer",
            "Sales.ApproveOrder", "Sales.CompleteOrder", "Sales.CreatePOS", "Sales.ViewOrders", "Sales.ViewCustomerContact");
        var (_, mgrEmail) = await env.CreateUserAsync("qa05-p2-manager",
            "System.StoreSettings", "Inventory.ViewCosts", "Sales.OverrideMinimumPrice", "Sales.CreatePOS");
        var owner = await env.SignInExistingAsync(ownerEmail);
        var privilegedNonOwner = await env.SignInExistingAsync(mgrEmail);

        // 1. Even an admin with System.ManageUsers + Step-Up MUST NOT be able to grant Sales.ApproveBelowCostOffer to any custom role!
        var roleStepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        using var createRoleRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/identity/roles", new
        {
            code = "qa05-delegate-role",
            name = "Attempted Delegate",
            permissionCodes = new[] { "System.StoreSettings", "Sales.ApproveBelowCostOffer" }
        }, roleStepUp);
        Assert.True(createRoleRes.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Forbidden or HttpStatusCode.Conflict,
            $"Expected 400/403/409 when creating custom role with OwnerOnly permission, got {(int)createRoleRes.StatusCode}");

        // Create a clean custom role then attempt to add Sales.ApproveBelowCostOffer via PUT /roles/{id}/permissions
        var roleStepUp2 = await env.StepUpHeadersAsync(owner, ownerEmail, roleStepUp[StepUpService.HeaderName]);
        using var validRoleRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/identity/roles", new
        {
            code = "qa05-clean-role",
            name = "Clean Role",
            permissionCodes = new[] { "System.StoreSettings" }
        }, roleStepUp2);
        Assert.Equal(HttpStatusCode.OK, validRoleRes.StatusCode);
        var createdRole = await validRoleRes.Content.ReadFromJsonAsync<JsonElement>();
        var createdRoleId = createdRole.GetProperty("id").GetGuid();

        // Creating a role increments RbacRevision (invalidating older sessions) -> re-sign in cleanly
        owner = await env.SignInExistingAsync(ownerEmail);
        privilegedNonOwner = await env.SignInExistingAsync(mgrEmail);

        var roleStepUp3 = await env.StepUpHeadersAsync(owner, ownerEmail, roleStepUp2[StepUpService.HeaderName]);
        using var escalateRoleRes = await TestSignIn.SendJsonAsync(owner, HttpMethod.Put, $"/api/v1/admin/identity/roles/{createdRoleId}/permissions", new
        {
            permissionCodes = new[] { "System.StoreSettings", "Sales.ApproveBelowCostOffer" }
        }, roleStepUp3);
        Assert.True(escalateRoleRes.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Forbidden or HttpStatusCode.Conflict,
            $"Expected 400/403/409 when updating custom role with OwnerOnly permission, got {(int)escalateRoleRes.StatusCode}");

        // 2. Setup partner-financed unit (LossSharingEnabled=true) so partner warning & downstream observation are both verified
        var partner = await env.Retail.Partners.CreateAsync(new PartnerRequest("QA Loss Partner", "01077778888",
            new DateOnly(2026, 1, 1), 40m, PartnerBasis.FinancedParts, LossSharingEnabled: true));
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("QA BelowCost GPU", "New", 1, 1000m, 1300m, PartnerId: partner.Id));
        await env.Retail.PublishAsync(gpu);

        var now = env.Clock.GetUtcNow();
        // Manager with OverrideMinimumPrice + ViewCosts + StoreSettings STILL cannot create below-cost draft!
        using var mgrDraft = await TestSignIn.PostJsonAsync(privilegedNonOwner, "/api/v1/admin/content/offers", new
        {
            titleAr = "محاولة مدير", titleEn = "Manager Try", startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(2),
            priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        Assert.Equal(HttpStatusCode.Forbidden, mgrDraft.StatusCode);

        // Owner creates bounded below-cost draft
        using var draftRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "تصفية مستقلة", titleEn = "Independent Clearance", startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(2),
            priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        Assert.Equal(HttpStatusCode.OK, draftRes.StatusCode);
        var draft = (await draftRes.Content.ReadFromJsonAsync<OfferView>())!;

        // Preview impact
        var impact = await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview");
        Assert.NotNull(impact);
        Assert.True(impact!.HasPartnerFinancedUnits);
        Assert.Equal(100m, impact.TotalMaxExposure);

        // Stale rowVersion rejected 409
        var approveStepUp = await env.StepUpHeadersAsync(owner, ownerEmail, roleStepUp3[StepUpService.HeaderName]);
        using var staleRowRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Clearance reason", rowVersion = draft.RowVersion + 99, scopeHash = impact.ScopeHash }, approveStepUp);
        Assert.Equal(HttpStatusCode.Conflict, staleRowRes.StatusCode);

        // Stale scopeHash rejected 409
        var approveStepUp2 = await env.StepUpHeadersAsync(owner, ownerEmail, approveStepUp[StepUpService.HeaderName]);
        using var wrongHashRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Clearance reason", rowVersion = draft.RowVersion, scopeHash = "0000000000000000" }, approveStepUp2);
        Assert.Equal(HttpStatusCode.Conflict, wrongHashRes.StatusCode);

        // Valid approval with Step-Up -> MUST stay Draft (NOT published!) and write BOTH security_audit_events AND business audit_entries!
        var approveStepUp3 = await env.StepUpHeadersAsync(owner, ownerEmail, approveStepUp2[StepUpService.HeaderName]);
        using var approveRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "End-of-generation clearance", rowVersion = draft.RowVersion, scopeHash = impact.ScopeHash }, approveStepUp3);
        Assert.Equal(HttpStatusCode.OK, approveRes.StatusCode);
        var approved = (await approveRes.Content.ReadFromJsonAsync<OfferView>())!;
        Assert.Equal(OfferStatus.Draft, approved.Status);
        Assert.True(approved.BelowCostApproved);

        // NOT visible publicly before explicit /publish!
        var beforePubDetail = await env.Anonymous.GetFromJsonAsync<StoreItemDetail>($"/api/v1/store/items/{gpu.Code}");
        Assert.Null(beforePubDetail!.OfferPrice);

        // Verify DUAL audit logs in PostgreSQL!
        await using (var auditDb = env.Database.CreateAuditContext())
        {
            var secEvent = await auditDb.SecurityAuditEvents
                .SingleOrDefaultAsync(e => e.EventType == "Offer.BelowCostApproved" && e.ActorUserAccountId == ownerId);
            Assert.NotNull(secEvent);
            Assert.Contains("End-of-generation clearance", secEvent!.SafeMetadata);
            Assert.Contains("maxExposure", secEvent.SafeMetadata);

            var bizEntries = await auditDb.AuditEntries
                .Where(e => e.Module == "Storefront" && e.Entity == "offers" && e.EntityId == draft.Id.ToString())
                .ToListAsync();
            Assert.True(bizEntries.Count >= 2, $"Expected business audit_entries for Create + ApproveBelowCost on Offer {draft.Id}, found {bizEntries.Count}");
            Assert.Contains(bizEntries, e => e.Action == AuditAction.Updated && e.Changes.Contains("BelowCostApproved", StringComparison.Ordinal));
        }

        // Explicit publish -> now visible & sellable; observe partner loss-sharing posting on Completed order (without changing P05-FIN-01)
        using var pubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{approved.Id}/publish", new { rowVersion = approved.RowVersion });
        Assert.Equal(HttpStatusCode.OK, pubRes.StatusCode);

        using var sellRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "Clearance Buyer", phone = "01022001111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 900m } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.OK, sellRes.StatusCode);
        var sold = (await sellRes.Content.ReadFromJsonAsync<OrderView>())!;
        using var p1 = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{sold.Id}/status", new { status = OrderStatus.Preparing, rowVersion = sold.RowVersion });
        var p1v = (await p1.Content.ReadFromJsonAsync<OrderView>())!;
        using var p2 = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{sold.Id}/status", new { status = OrderStatus.Delivered, rowVersion = p1v.RowVersion });
        var p2v = (await p2.Content.ReadFromJsonAsync<OrderView>())!;
        using var p3 = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{sold.Id}/complete", new { rowVersion = p2v.RowVersion });
        Assert.Equal(HttpStatusCode.OK, p3.StatusCode);

        // Approved P05-FIN-01 policy (2026-12-19): store bears 100% of promotional loss on an owner-approved below-cost offer
        // even when partner.LossSharingEnabled = true (absent an explicit partner promotional-loss agreement) -> 0 partner share, 0 adjustment!
        await using (var rtDb = env.Database.CreateRetailContext())
        {
            var earning = await rtDb.PartnerEarnings.SingleAsync(e => e.OrderId == sold.Id && e.PartnerId == partner.Id);
            Assert.Equal((-100m, 0m, EarningStatus.Outstanding), (earning.GrossProfit, earning.Amount, earning.Status));
            var adjustments = await rtDb.PartnerAdjustments.Where(a => a.PartnerEarningId == earning.Id).ToListAsync();
            Assert.Empty(adjustments);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // DEFECT REPRODUCER P05-QA-01: ScopeHash omits unit costs/inventory + Publish ignores cost increase on approved unit
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Defect_P05_QA_01_below_cost_approval_must_reject_stale_preview_after_unit_cost_or_inventory_change_and_reject_publish_after_cost_rise()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("qa05-d01-owner",
            "System.StoreSettings", "Inventory.ViewCosts", "Sales.ApproveBelowCostOffer");

        // Start with 1 unit @ cost 1000, regular price 1200, offer price 900 (max exposure = 100 EGP, 0 partner units)
        var partner = await env.Retail.Partners.CreateAsync(new PartnerRequest("Surprise Partner", "01088887777",
            new DateOnly(2026, 1, 1), 50m, PartnerBasis.FinancedParts, LossSharingEnabled: false));
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("Scope Drift GPU", "New", 1, 1000m, 1200m));
        await env.Retail.PublishAsync(gpu);

        var now = env.Clock.GetUtcNow();
        using var draftRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض تغير التكلفة", titleEn = "Cost Drift Offer", startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3),
            priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        var draft = (await draftRes.Content.ReadFromJsonAsync<OfferView>())!;

        // Owner previews impact: 1 unit, cost 1000, maxExposure = 100, hasPartnerFinancedUnits = false
        var preview = await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview");
        Assert.NotNull(preview);
        Assert.Equal((1, 100m, false), (preview!.TotalAffectedUnits, preview.TotalMaxExposure, preview.HasPartnerFinancedUnits));

        // BEFORE owner approves: 3 MORE partner-financed units arrive at cost 1500 (exposure jumps 100 -> 1900 EGP!)
        Guid originalUnitId;
        await using (var db = env.Database.CreateRetailContext())
            originalUnitId = (await db.Units.SingleAsync(u => u.StockItemId == gpu.Id)).Id;
        await env.Retail.StockItems.RestockAsync(gpu.Id, new RestockRequest(3, 1500m, "Expensive Restock"));
        await using (var db = env.Database.CreateRetailContext())
        {
            var newUnits = await db.Units.Where(u => u.StockItemId == gpu.Id && u.Id != originalUnitId).ToListAsync();
            foreach (var unit in newUnits) unit.PartnerId = partner.Id;
            await db.SaveChangesAsync();
        }

        // Approving with the STALE preview.ScopeHash MUST fail 409 so owner reloads the preview showing 4 units & 1900 EGP exposure!
        var stepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        using var staleApproveRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Approved expecting 100 EGP loss only", rowVersion = draft.RowVersion, scopeHash = preview.ScopeHash }, stepUp);

        Assert.Equal(HttpStatusCode.Conflict, staleApproveRes.StatusCode);
    }

    [Fact]
    public async Task Defect_P05_QA_01b_below_cost_publish_must_reject_when_approved_unit_cost_rises_after_approval()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("qa05-d01b-owner",
            "System.StoreSettings", "Inventory.ViewCosts", "Sales.ApproveBelowCostOffer");

        // 1 unit @ cost 1000, regular price 1200, offer price 900 (approved max loss = 100 EGP)
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("Post-Approve Cost Rise GPU", "New", 1, 1000m, 1200m));
        await env.Retail.PublishAsync(gpu);

        var now = env.Clock.GetUtcNow();
        using var draftRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض ارتفاع التكلفة بعد الاعتماد", titleEn = "Post-Approval Cost Rise Offer",
            startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3), priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        var draft = (await draftRes.Content.ReadFromJsonAsync<OfferView>())!;
        var preview = await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview");
        var stepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        using var approveRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Approved for 100 EGP loss only", rowVersion = draft.RowVersion, scopeHash = preview!.ScopeHash }, stepUp);
        Assert.Equal(HttpStatusCode.OK, approveRes.StatusCode);
        var approved = (await approveRes.Content.ReadFromJsonAsync<OfferView>())!;

        // Simulate unit acquisition cost adjustment AFTER approval but BEFORE publish (1000 -> 1400; loss jumps 100 -> 500 EGP!)
        await using (var db = env.Database.CreateRetailContext())
        {
            var unit = await db.Units.SingleAsync(u => u.StockItemId == gpu.Id);
            unit.AcquisitionCost = 1400m;
            await db.SaveChangesAsync();
        }

        // Publishing MUST reject because the approved unit's cost exceeded ApprovedUnitCostSnapshot (1000)!
        using var pubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{approved.Id}/publish",
            new { rowVersion = approved.RowVersion });
        Assert.True(pubRes.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Conflict,
            $"Expected 400/409 when approved unit cost increased before publish, got {(int)pubRes.StatusCode}");
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // DEFECT REPRODUCER P05-QA-02: Online order confirmation claims unapproved restocked unit below cost!
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task Defect_P05_QA_02_online_order_confirmation_must_not_claim_unapproved_restocked_unit_for_below_cost_offer_or_higher_cost_unit()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("qa05-d02-owner",
            "System.StoreSettings", "Inventory.ViewCosts", "Sales.ApproveBelowCostOffer", "Sales.ApproveOrder", "Sales.ViewOrders");

        // 1. Receive ONLY 1 unit (U1, cost 1000, price 1200)
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("Online Leak GPU", "New", 1, 1000m, 1200m));
        await env.Retail.PublishAsync(gpu);

        Guid approvedUnitId;
        await using (var db = env.Database.CreateRetailContext())
            approvedUnitId = (await db.Units.SingleAsync(u => u.StockItemId == gpu.Id)).Id;

        // 2. Owner approves & publishes below-cost offer = 800 strictly covering U1 ONLY
        var now = env.Clock.GetUtcNow();
        using var draftRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "تصفية قطعة واحدة", titleEn = "Single Unit Clearance", startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3),
            priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 800m } }
        });
        var draft = (await draftRes.Content.ReadFromJsonAsync<OfferView>())!;
        var preview = await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview");
        var stepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        using var approveRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Clear only U1", rowVersion = draft.RowVersion, scopeHash = preview!.ScopeHash }, stepUp);
        var approved = (await approveRes.Content.ReadFromJsonAsync<OfferView>())!;
        using var pubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{approved.Id}/publish", new { rowVersion = approved.RowVersion });
        Assert.Equal(HttpStatusCode.OK, pubRes.StatusCode);

        // 3. Restock a NEW unit (U2, cost 1000) AFTER approval -> U2 is NOT in approved_unit_ids!
        env.Clock.Advance(TimeSpan.FromMinutes(1));
        await env.Retail.StockItems.RestockAsync(gpu.Id, new RestockRequest(1, 1000m, "Unapproved Restock"));

        Guid unapprovedUnitId;
        await using (var db = env.Database.CreateRetailContext())
            unapprovedUnitId = (await db.Units.SingleAsync(u => u.StockItemId == gpu.Id && u.Id != approvedUnitId)).Id;

        // 4. Two online customers place New orders for qty=1 while U1 is still Available (online New does not reserve stock)
        using var orderARes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Online Buyer A", phone = "01023001111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, orderARes.StatusCode);
        var orderA = (await orderARes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(800m, orderA.Subtotal);

        using var orderBRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Online Buyer B", phone = "01023002222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, orderBRes.StatusCode);
        var orderB = (await orderBRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(800m, orderB.Subtotal);

        // 5. Confirm Order A -> claims approved U1 (valid!)
        using var confirmARes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderA.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = 1L });
        Assert.Equal(HttpStatusCode.OK, confirmARes.StatusCode);

        // 6. Confirm Order B -> MUST NOT claim unapproved restocked U2 at 800 (200 EGP below cost)! Must reject 409!
        using var confirmBRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderB.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = 1L });

        Assert.Equal(HttpStatusCode.Conflict, confirmBRes.StatusCode);
        await using (var db = env.Database.CreateRetailContext())
        {
            var u2 = await db.Units.SingleAsync(u => u.Id == unapprovedUnitId);
            Assert.Equal(UnitStatus.Available, u2.Status);
        }
    }
}
