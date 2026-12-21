using System.Net;
using System.Net.Http.Json;
using HardwareStore.Modules.Catalog;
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
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>Phase 05 Package 1: Pricing & Offers (DEC-02 snapshots, legacy safety, time boundaries, visibility, invoice/returns/analytics, permissions).</summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase05PricingAndOffersTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string BeforeM82 = "20261219150001_M81_OrderComponentSerialSnapshots";
    private static readonly Guid Actor = Guid.NewGuid();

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
            var bootstrapActor = await EmailCodeSignInTests.CreateAccountAsync(Database, "p05-setup@example.test", verified: true, active: true,
                roleCode: "p05-setup-role", "System.StoreSettings");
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

        public async Task<(HttpClient Client, Guid AccountId)> SignedInAsync(string name, params string[] permissions)
        {
            var id = await EmailCodeSignInTests.CreateAccountAsync(Database, $"{name}@example.test", verified: true, active: true,
                roleCode: $"{name}-role", permissions);
            var client = NewClient();
            await TestSignIn.SignInAsync(client, Factory.Services, $"{name}@example.test");
            return (client, id);
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    [Fact]
    public async Task M81_to_M82_upgrade_has_no_pending_model_changes_and_leaves_legacy_orders_without_fabricated_offer_history()
    {
        var dbName = $"phase05_m82_{Guid.NewGuid():N}";
        await using (var admin = new NpgsqlConnection(fixture.ConnectionString))
        {
            await admin.OpenAsync();
            await using var cmd = admin.CreateCommand();
            cmd.CommandText = $"CREATE DATABASE \"{dbName}\"";
            await cmd.ExecuteNonQueryAsync();
        }

        var connStr = new NpgsqlConnectionStringBuilder(fixture.ConnectionString) { Database = dbName }.ConnectionString;
        var database = new OwnerBootstrapDatabase(connStr);
        await using (var identity = database.CreateIdentityContext()) await identity.Database.MigrateAsync();
        await using (var catalog = database.CreateCatalogContext()) await catalog.Database.MigrateAsync();
        await using (var storefront = database.CreateStorefrontContext())
        {
            await storefront.Database.MigrateAsync();
            Assert.False(storefront.Database.HasPendingModelChanges());
        }
        await using (var retailBefore = database.CreateRetailContext())
        {
            await retailBefore.GetService<IMigrator>().MigrateAsync(BeforeM82);
        }

        var legacyOrderId = Guid.CreateVersion7();
        var legacyItemId = Guid.CreateVersion7();
        var legacyStockId = Guid.CreateVersion7();
        var legacyUnitId = Guid.CreateVersion7();
        var legacyInvoiceToken = "legacy-m81-invoice-token-123456";
        await using (var conn = new NpgsqlConnection(connStr))
        {
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO stock_items (id, code, slug, condition, model_name, model_key, price, is_hidden, has_box, specs, photos, created_at_utc, updated_at_utc, row_version)
                VALUES (@sid, 'MA-9001', 'legacy-gpu', 'New', 'Legacy GPU', 'legacygpu', 1000.00, false, false, '{}'::jsonb, '[]'::jsonb, now(), now(), 1);
                INSERT INTO inventory_units (id, stock_item_id, name, condition, acquisition_cost, status, received_at_utc, created_at_utc, row_version)
                VALUES (@uid, @sid, 'Legacy GPU', 'New', 600.00, 'Sold', now(), now(), 1);
                INSERT INTO store_orders (id, reference, tracking_token, channel, customer_name, phone_number, phone_has_whatsapp, fulfillment_method, status, payment_status, payment_method, payment_required, subtotal, coupon_discount, delivery_fee, total, upfront_amount, deposit_amount, paid_amount, refunded_amount, is_blacklisted, reservation_auto_release, created_at_utc, updated_at_utc, row_version)
                VALUES (@oid, 'MAS-20261219-900001', 'legacy-track-tok', 'Online', 'Legacy Buyer', '01012345678', true, 'Pickup', 'Delivered', 'Paid', 'Cash', false, 900.00, 0.00, 0.00, 900.00, 0.00, 0.00, 900.00, 0.00, false, false, now(), now(), 1);
                INSERT INTO order_items (id, order_id, stock_item_id, unit_id, name, code, quantity, unit_price, line_total, discount_amount, direct_expense_amount, unit_cost_snapshot, net_profit)
                VALUES (@iid, @oid, @sid, @uid, 'Legacy GPU', 'MA-9001', 1, 1000.00, 1000.00, 100.00, 0.00, 600.00, 300.00);
                INSERT INTO order_item_components (id, order_item_id, unit_id, allocation_percent, revenue_amount, discount_amount, direct_expense_amount, cost_amount, net_profit)
                VALUES (gen_random_uuid(), @iid, @uid, 100.00, 1000.00, 100.00, 0.00, 600.00, 300.00);
                INSERT INTO invoices (id, order_id, number, year, sequence, access_token, issued_at_utc, created_at_utc)
                VALUES (gen_random_uuid(), @oid, 'INV-2026-0001', 2026, 1, @tok, now(), now());
                """;
            cmd.Parameters.AddWithValue("sid", legacyStockId);
            cmd.Parameters.AddWithValue("uid", legacyUnitId);
            cmd.Parameters.AddWithValue("oid", legacyOrderId);
            cmd.Parameters.AddWithValue("iid", legacyItemId);
            cmd.Parameters.AddWithValue("tok", legacyInvoiceToken);
            await cmd.ExecuteNonQueryAsync();
        }

        await using (var retailAfter = database.CreateRetailContext())
        {
            await retailAfter.Database.MigrateAsync();
            Assert.False(retailAfter.Database.HasPendingModelChanges());
        }

        var retail = database.CreateRetailServices();
        var detail = await retail.Orders.GetAdminOrderDetailAsync(legacyOrderId, includeSerials: true);
        var adminLine = Assert.Single(detail.Order.Items);
        Assert.Equal((1000m, 1000m, 100m), (adminLine.UnitPrice, adminLine.LineTotal, adminLine.DiscountAmount));
        Assert.Null(adminLine.OriginalUnitPrice);
        Assert.Null(adminLine.OfferUnitPrice);
        Assert.Null(adminLine.OfferDiscountAmount);
        Assert.Null(adminLine.OfferId);
        Assert.Null(adminLine.OfferTitleAr);
        Assert.Null(adminLine.OfferTitleEn);
        Assert.Null(adminLine.OfferAppliedAtUtc);

        var invoice = await new InvoiceService(new RetailDbFactory(connStr), TimeProvider.System).GetByTokenAsync(legacyInvoiceToken);
        var invLine = Assert.Single(invoice.Lines);
        Assert.Null(invLine.OriginalUnitPrice);
        Assert.Null(invLine.OfferUnitPrice);
        Assert.Null(invLine.OfferDiscountAmount);
        Assert.Null(invLine.OfferId);
        Assert.Null(invLine.OfferAppliedAtUtc);
    }

    private sealed class RetailDbFactory(string connectionString) : IDbContextFactory<RetailDbContext>
    {
        public RetailDbContext CreateDbContext() =>
            new(new DbContextOptionsBuilder<RetailDbContext>().UseNpgsql(connectionString).Options);
    }

    [Fact]
    public async Task DEC_02_offer_snapshot_is_consistent_from_catalog_to_checkout_immutable_after_offer_edit_and_expiry_and_matches_invoice_returns_and_analytics()
    {
        await using var env = await Env.StartAsync(fixture);
        var (admin, _) = await env.SignedInAsync("offer-admin",
            "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.CompleteOrder",
            "Sales.ViewCustomerContact", "Sales.ProcessReturn", "Finance.VerifyPayment", "Finance.ViewReports", "Inventory.ViewCosts", "Inventory.ViewSerials");

        // Seed published StockItem (InBuild=900, WithBoard=950, Alone=1000, Cost=700, Qty=4)
        var stockItem = await env.Retail.ReceiveItemAsync(new ReceiptLine("RTX Offer GPU", "New", 4, 700m, 900m, WithBoardExtra: 50m, AloneExtra: 100m));
        await env.Retail.PublishAsync(stockItem);

        // Seed published Ready Build (SalePrice=2000, Cost=1200)
        var buildUnits = await env.Retail.ReceiveUnitsAsync(Receipt(Guid.NewGuid(), null,
            [new ReceiptLine("Build CPU", "New", 1, 700m, 1100m), new ReceiptLine("Build Board", "New", 1, 500m, 900m)]), Actor);
        var createdBuild = await env.Retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Offer PC", [.. buildUnits.Select(u => u.Id)]));
        var updatedBuild = await env.Retail.Assemblies.UpdateAssemblyAsync(createdBuild.Id,
            new AssemblyUpdateRequest("Offer PC", "تجميعة العرض", "Offer PC", 2000m, createdBuild.RowVersion));
        var publishedBuild = await env.Retail.Assemblies.SetAssemblyPublishedAsync(updatedBuild.Id, true, updatedBuild.RowVersion);

        var startUtc = env.Clock.GetUtcNow().AddMinutes(-10);
        var endUtc = env.Clock.GetUtcNow().AddHours(2);

        // Create & publish offer covering both StockItem (850) and Assembly (1750)
        using var createRes = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض ديسمبر الأصلي",
            titleEn = "Original December Offer",
            startsAtUtc = startUtc,
            endsAtUtc = endUtc,
            priority = 10,
            items = new object[]
            {
                new { productId = stockItem.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 850m },
                new { productId = publishedBuild.Id, itemKind = OfferItemKind.Assembly, discountType = OfferDiscountType.FixedPrice, offerPrice = 1750m }
            }
        });
        Assert.Equal(HttpStatusCode.OK, createRes.StatusCode);
        var createdOffer = (await createRes.Content.ReadFromJsonAsync<OfferView>())!;
        using var pubRes = await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{createdOffer.Id}/publish",
            new { rowVersion = createdOffer.RowVersion });
        Assert.Equal(HttpStatusCode.OK, pubRes.StatusCode);
        var publishedOffer = (await pubRes.Content.ReadFromJsonAsync<OfferView>())!;

        // 1. Verify Catalog, Cards, Detail, Assemblies, and Quote all report identical offer prices
        var catalogPage = await env.Anonymous.GetFromJsonAsync<StoreItemPage>("/api/v1/store/items");
        var catalogCard = Assert.Single(catalogPage!.Items, i => i.Code == stockItem.Code);
        Assert.Equal(850m, catalogCard.OfferPrice);

        var cards = await env.Anonymous.GetFromJsonAsync<List<StoreItemCard>>($"/api/v1/store/items/cards?code={stockItem.Code}");
        Assert.Equal(850m, Assert.Single(cards!).OfferPrice);

        var detail = await env.Anonymous.GetFromJsonAsync<StoreItemDetail>($"/api/v1/store/items/{stockItem.Code}");
        Assert.Equal(850m, detail!.OfferPrice);

        var buildDetail = await env.Anonymous.GetFromJsonAsync<AssemblyPublicView>($"/api/v1/store/assemblies/{publishedBuild.Code}");
        Assert.Equal(1750m, buildDetail!.OfferPrice);

        using var quoteRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/quote", new
        {
            items = new object[]
            {
                new { code = stockItem.Code, quantity = 2, priceOption = OrderPriceOption.Alone },
                new { code = publishedBuild.Code, quantity = 1 }
            }
        });
        Assert.Equal(HttpStatusCode.OK, quoteRes.StatusCode);
        var quoteDoc = (await quoteRes.Content.ReadFromJsonAsync<QuoteDocument>())!;
        Assert.Equal(2 * 850m + 1750m, quoteDoc.Quote.Total);
        var quotedStockLine = quoteDoc.Quote.Lines.Single(l => l.Code == stockItem.Code);
        Assert.Equal((850m, 1700m, 1000m, 850m, 300m, publishedOffer.Id),
            (quotedStockLine.UnitPrice, quotedStockLine.LineTotal, quotedStockLine.OriginalUnitPrice,
                quotedStockLine.OfferUnitPrice, quotedStockLine.OfferDiscountAmount, quotedStockLine.OfferId));

        // 2. Place online order via HTTP Checkout
        var purchaseTime = env.Clock.GetUtcNow().ToUniversalTime();
        using var orderRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Offer Buyer", phone = "01099887766", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            items = new object[]
            {
                new { code = stockItem.Code, quantity = 2, priceOption = OrderPriceOption.Alone },
                new { code = publishedBuild.Code, quantity = 1 }
            }
        });
        Assert.Equal(HttpStatusCode.OK, orderRes.StatusCode);
        var placedCustomer = (await orderRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(3450m, placedCustomer.Subtotal);
        var placedStock = placedCustomer.Items.Single(i => i.Code == stockItem.Code);
        Assert.Equal((1000m, 2000m, 300m, 1000m, 850m, 300m, publishedOffer.Id, "عرض ديسمبر الأصلي", "Original December Offer"),
            (placedStock.UnitPrice, placedStock.LineTotal, placedStock.DiscountAmount,
                placedStock.OriginalUnitPrice, placedStock.OfferUnitPrice, placedStock.OfferDiscountAmount,
                placedStock.OfferId, placedStock.OfferTitleAr, placedStock.OfferTitleEn));
        Assert.Equal(purchaseTime, placedStock.OfferAppliedAtUtc);

        var placedBuild = placedCustomer.Items.Single(i => i.Code == publishedBuild.Code);
        Assert.Equal((2000m, 2000m, 250m, 2000m, 1750m, 250m, publishedOffer.Id),
            (placedBuild.UnitPrice, placedBuild.LineTotal, placedBuild.DiscountAmount,
                placedBuild.OriginalUnitPrice, placedBuild.OfferUnitPrice, placedBuild.OfferDiscountAmount, placedBuild.OfferId));

        // 3. Edit the published offer (different title & price) AND expire it at exact EndsAtUtc boundary (P05-BUG-02)
        using var editRes = await TestSignIn.SendJsonAsync(admin, HttpMethod.Put, $"/api/v1/admin/content/offers/{publishedOffer.Id}", new
        {
            titleAr = "عرض معدّل لاحقًا",
            titleEn = "Mutated Offer Later",
            startsAtUtc = startUtc,
            endsAtUtc = endUtc,
            priority = 10,
            rowVersion = publishedOffer.RowVersion,
            items = new object[]
            {
                new { productId = stockItem.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 930m },
                new { productId = publishedBuild.Id, itemKind = OfferItemKind.Assembly, discountType = OfferDiscountType.FixedPrice, offerPrice = 1900m }
            }
        });
        Assert.Equal(HttpStatusCode.OK, editRes.StatusCode);

        // Advance clock to EXACT EndsAtUtc: half-open [StartsAt, EndsAt) means offer is NOW EXPIRED (P05-BUG-02)
        env.Clock.Advance(endUtc - env.Clock.GetUtcNow());
        var publicAfterExpiry = await env.Anonymous.GetFromJsonAsync<List<PublicOfferView>>("/api/v1/content/offers");
        Assert.Empty(publicAfterExpiry!);
        using var quoteAfterExpiryRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/quote", new
        {
            items = new object[] { new { code = stockItem.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        var quoteAfterExpiry = (await quoteAfterExpiryRes.Content.ReadFromJsonAsync<QuoteDocument>())!;
        Assert.Equal(1000m, quoteAfterExpiry.Quote.Total);
        Assert.Null(Assert.Single(quoteAfterExpiry.Quote.Lines).OfferId);

        // 4. Confirm, pay, prepare, deliver, complete order — verify frozen snapshot survives offer mutation & expiry
        var orderDetail = await env.Retail.Orders.GetAdminOrderDetailAsync(placedCustomer.Id, includeSerials: true);
        var order = orderDetail.Order;
        order = await env.Retail.Payments.AddPaymentAsync(order.Id, new OrderPaymentRequest(OrderPaymentMethod.Cash, order.Total, null, order.RowVersion), Actor);
        order = await env.Retail.StatusesAsync(order, OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered);
        order = await env.Retail.OrderStatus.CompleteOrderAsync(order.Id, new CompleteOrderRequest(order.RowVersion, null), Actor);

        // Invoice carries frozen pre-mutation snapshot!
        var invoiceDoc = await admin.GetFromJsonAsync<InvoiceDocument>($"/api/v1/admin/retail/orders/{order.Id}/invoice");
        Assert.NotNull(invoiceDoc);
        Assert.Equal((4000m, 550m, 3450m), (invoiceDoc!.Invoice.LinesTotal, invoiceDoc.Invoice.Discount, invoiceDoc.Invoice.Total));
        var invStock = invoiceDoc.Invoice.Lines.Single(l => l.Code == stockItem.Code);
        Assert.Equal((1000m, 850m, 300m, publishedOffer.Id, "عرض ديسمبر الأصلي", "Original December Offer", purchaseTime),
            (invStock.OriginalUnitPrice, invStock.OfferUnitPrice, invStock.OfferDiscountAmount,
                invStock.OfferId, invStock.OfferTitleAr, invStock.OfferTitleEn, invStock.OfferAppliedAtUtc));

        // 5. Analytics / Business Report & Dashboard (P05-BUG-01: BuildSales uses post-discount net!)
        var today = HardwareStore.Common.Domain.BusinessDay.Of(env.Clock.GetUtcNow(), BusinessZone);
        var report = await env.Retail.Reports.BuildReportAsync(today, today);
        Assert.Equal((3450m, 550m, 2600m, 850m), (report.GrossSales, report.Discounts, report.CostOfGoods, report.NetItemProfit));

        var dashboard = await env.Retail.Dashboard.BuildAsync(today, today, BusinessZone);
        Assert.Equal(3450m, dashboard.Current.GrossSales);
        Assert.Equal(new DashboardBuildSales(1, 1750m, 0, 0m, 1, 1700m), dashboard.BuildSales);
        Assert.Equal(3450m, dashboard.NewVsUsed.Sum(r => r.Sales));

        // 6. Returns: MaxRefund on 1 unit of the discounted 2-unit line is 850 (NOT 1000!)
        var reloadedDetail = await env.Retail.Orders.GetAdminOrderDetailAsync(order.Id, includeSerials: true);
        var stockOrderItem = reloadedDetail.Order.Items.Single(i => i.Code == stockItem.Code);
        var oneUnit = reloadedDetail.Units.First(u => u.OrderItemId == stockOrderItem.Id);
        Assert.Equal(850m, oneUnit.MaxRefund);
        Assert.Equal(400, await StatusCodeAsync(() => env.Retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(order.Id, stockOrderItem.Id, oneUnit.UnitId, 850.01m, "Over-refund attempt"), Actor)));
        var ret = await env.Retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(order.Id, stockOrderItem.Id, oneUnit.UnitId, 850m, "Customer return"), Actor);
        Assert.Equal(850m, ret.RefundAmount);
    }

    [Fact]
    public async Task Offers_hide_hidden_or_unscheduled_targets_enforce_publish_guards_on_update_and_respect_custom_permissions()
    {
        await using var env = await Env.StartAsync(fixture);
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "offer-manager@example.test", verified: true, active: true,
            roleCode: "offer-manager-role", "System.StoreSettings");
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "stock-adjuster@example.test", verified: true, active: true,
            roleCode: "stock-adjuster-role", "Inventory.StockAdjust");
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "viewer-only@example.test", verified: true, active: true,
            roleCode: "viewer-only-role", "Sales.ViewOrders");
        var settingsOnly = env.NewClient();
        await TestSignIn.SignInAsync(settingsOnly, env.Factory.Services, "offer-manager@example.test");
        var stockAdjuster = env.NewClient();
        await TestSignIn.SignInAsync(stockAdjuster, env.Factory.Services, "stock-adjuster@example.test");
        var noSettings = env.NewClient();
        await TestSignIn.SignInAsync(noSettings, env.Factory.Services, "viewer-only@example.test");

        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("Guard GPU", "New", 2, 500m, 900m, WithBoardExtra: 50m, AloneExtra: 100m));
        await env.Retail.PublishAsync(item);
        var hiddenItem = await env.Retail.ReceiveItemAsync(new ReceiptLine("Hidden GPU", "New", 2, 500m, 900m, AloneExtra: 100m, IsHidden: true));

        // Custom permission matrix
        Assert.Equal(HttpStatusCode.Forbidden, (await noSettings.GetAsync("/api/v1/admin/content/offers")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await settingsOnly.GetAsync("/api/v1/admin/content/offers")).StatusCode);

        // OfferPriceFloor rejects offer below acquisition cost (499 < 500)
        using var belowCostRes = await TestSignIn.PostJsonAsync(settingsOnly, "/api/v1/admin/content/offers", new
        {
            titleAr = "تحت التكلفة",
            titleEn = "Below Cost",
            startsAtUtc = env.Clock.GetUtcNow().AddMinutes(-5),
            endsAtUtc = env.Clock.GetUtcNow().AddHours(3),
            priority = 1,
            items = new object[]
            {
                new { productId = item.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 499m }
            }
        });
        Assert.Equal(HttpStatusCode.BadRequest, belowCostRes.StatusCode);

        // Valid published offer
        using var okRes = await TestSignIn.PostJsonAsync(settingsOnly, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض صحيح",
            titleEn = "Valid Offer",
            startsAtUtc = env.Clock.GetUtcNow().AddMinutes(-5),
            endsAtUtc = env.Clock.GetUtcNow().AddHours(3),
            priority = 1,
            items = new object[]
            {
                new { productId = item.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 850m }
            }
        });
        var offer = (await okRes.Content.ReadFromJsonAsync<OfferView>())!;
        using var pubRes = await TestSignIn.PostJsonAsync(settingsOnly, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion });
        offer = (await pubRes.Content.ReadFromJsonAsync<OfferView>())!;

        // P05-BUG-03: Updating a Published offer to inject a hidden StockItem is rejected (400)
        using var hijackRes = await TestSignIn.SendJsonAsync(settingsOnly, HttpMethod.Put, $"/api/v1/admin/content/offers/{offer.Id}", new
        {
            titleAr = "عرض صحيح",
            titleEn = "Valid Offer",
            startsAtUtc = env.Clock.GetUtcNow().AddMinutes(-5),
            endsAtUtc = env.Clock.GetUtcNow().AddHours(3),
            priority = 1,
            rowVersion = offer.RowVersion,
            items = new object[]
            {
                new { productId = hiddenItem.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 850m }
            }
        });
        Assert.Equal(HttpStatusCode.BadRequest, hijackRes.StatusCode);

        // P05-BUG-03 & P05-BUG-06: If the StockItem is later hidden via HTTP, GET /content/offers invalidates output cache & stops showing it
        using var hideRes = await TestSignIn.PostJsonAsync(stockAdjuster, "/api/v1/admin/retail/stock-items/visibility", new { ids = new[] { item.Id }, hidden = true });
        Assert.Equal(HttpStatusCode.OK, hideRes.StatusCode);
        var publicOffers = await env.Anonymous.GetFromJsonAsync<List<PublicOfferView>>("/api/v1/content/offers");
        Assert.Empty(publicOffers!);

        // Unhiding via HTTP invalidates output cache and restores it immediately
        using var unhideRes = await TestSignIn.PostJsonAsync(stockAdjuster, "/api/v1/admin/retail/stock-items/visibility", new { ids = new[] { item.Id }, hidden = false });
        Assert.Equal(HttpStatusCode.OK, unhideRes.StatusCode);
        var restoredOffers = await env.Anonymous.GetFromJsonAsync<List<PublicOfferView>>("/api/v1/content/offers");
        Assert.Single(restoredOffers!);
    }

    [Fact]
    public async Task P05_BUG_12_in_build_only_item_without_explicit_price_option_succeeds_at_checkout_with_cpu_and_board()
    {
        await using var env = await Env.StartAsync(fixture);
        Guid cpuCatId, boardCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var taxonomy = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            var cpuCat = await taxonomy.SaveCategoryAsync(null, new CategoryInput("CPUs", "cpus-p05", null, null, null, 0, true, null, "CPU", ShowInBuilder: true));
            var boardCat = await taxonomy.SaveCategoryAsync(null, new CategoryInput("Boards", "boards-p05", null, null, null, 0, true, null, "BOARD", ShowInBuilder: true));
            cpuCatId = cpuCat.Id;
            boardCatId = boardCat.Id;
        }

        var cpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("InBuild-Only CPU", "New", 2, 500m, 1000m, cpuCatId, AloneExtra: 200m));
        await env.Retail.PublishAsync(cpu);
        var loadedCpu = await env.Retail.StockItems.GetAsync(cpu.Id, false, false);
        await env.Retail.StockItems.UpdateAsync(cpu.Id, new StockItemUpdate(
            loadedCpu.ModelName, loadedCpu.CategoryId, loadedCpu.BrandId, loadedCpu.ProductId, loadedCpu.Price, loadedCpu.WithBoardExtra,
            loadedCpu.AloneExtra, loadedCpu.WarrantyLabel, loadedCpu.WarrantyMonths, loadedCpu.HasBox, loadedCpu.IsHidden, loadedCpu.InternalNote,
            loadedCpu.Specs, loadedCpu.RowVersion, PriceOptions: new ItemPriceOptions(Alone: false, WithBoard: false, InBuild: true)));

        var board = await env.Retail.ReceiveItemAsync(new ReceiptLine("InBuild Board", "New", 2, 400m, 800m, boardCatId, AloneExtra: 150m));
        await env.Retail.PublishAsync(board);

        // Omit priceOption on the InBuild-only CPU; server must load BuildPriceRule and allow checkout with CPU+BOARD
        using var checkoutRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Builder Buyer", phone = "01055443322", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            items = new object[]
            {
                new { code = cpu.Code, quantity = 1 },
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.InBuild }
            }
        });
        Assert.Equal(HttpStatusCode.OK, checkoutRes.StatusCode);
        var placed = (await checkoutRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(1800m, placed.Subtotal);
    }
}
