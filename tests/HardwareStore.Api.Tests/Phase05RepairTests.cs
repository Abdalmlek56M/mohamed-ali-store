using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Common.Domain;
using HardwareStore.Common.Infrastructure.Audit;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Authentication;
using HardwareStore.Modules.PcBuilder;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;
using static HardwareStore.Api.Tests.RetailReceipts;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Post-Independent-QA repair &amp; approved financial policies verification suite for Phase 05:
/// - Package 1: P05-QA-01 &amp; 01b (scopeHash mandatory + full scope lock at approve &amp; publish)
/// - Package 2: P05-QA-02 (online order confirmation cost/below-cost transactional verification)
/// - Package 3: P05-QA-03 (PC Builder multi-unit FIFO offer pricing parity)
/// - Package 4: P05-QA-04 &amp; OBS-02 (cart split stock reduction + bundle/with-board flag hygiene)
/// - Package 5: P05-FIN-01, P05-FIN-02, P05-FIN-03 (approved owner financial policies)
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase05RepairTests(OwnerBootstrapPostgreSqlFixture fixture)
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
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 12, 0, 0, TimeSpan.Zero));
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
                services.RemoveAll<IDbContextFactory<PurchasingDbContext>>();
                services.AddAuditedDbContextFactory<PurchasingDbContext>(database.ConnectionString);
            });

            var env = new Env(database, factory, clock);
            await env.BootstrapStoreAsync();
            return env;
        }

        private async Task BootstrapStoreAsync()
        {
            var setupActor = await EmailCodeSignInTests.CreateAccountAsync(Database, "p05-rep-setup@example.test",
                verified: true, active: true, roleCode: "p05-rep-setup-role", "System.StoreSettings");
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

        public async Task<(HttpClient Client, Guid AccountId, string Email)> SignedInOwnerAsync(string name)
        {
            var email = $"{name}@example.test";
            var id = await EmailCodeSignInTests.CreateAccountAsync(Database, email, verified: true, active: true,
                roleCode: "Owner", HardwareStore.Modules.Identity.Authorization.PermissionCatalog.All.ToArray());
            var client = NewClient();
            await TestSignIn.SignInAsync(client, Factory.Services, email);
            return (client, id, email);
        }

        public async Task<(HttpClient Client, Guid AccountId, string Email)> SignedInAsync(string name, params string[] permissions)
        {
            var email = $"{name}@example.test";
            var id = await EmailCodeSignInTests.CreateAccountAsync(Database, email, verified: true, active: true,
                roleCode: $"{name}-role", permissions);
            var client = NewClient();
            await TestSignIn.SignInAsync(client, Factory.Services, email);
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

        public async Task<HttpResponseMessage> InspectPaidReturnAsync(HttpClient client, string email, ReturnView pending, string? notes = null)
        {
            var cash = await Retail.AccountAsync(MoneyAccountKind.Cash);
            var headers = await AdminApiFactory.StepUpAsync(client, Factory, email);
            var inspection = new ReturnInspectRequest("New", notes, pending.RowVersion, cash.Id);
            return await TestSignIn.PostJsonAsync(client, $"/api/v1/admin/retail/returns/{pending.Id}/inspect", inspection, headers);
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // Package 1: P05-QA-01 & 01b — Mandatory scopeHash + Full Scope Lock (Approve & Publish)
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task P05_QA_01_scopeHash_is_mandatory_and_rejects_cost_unit_and_partner_drift_at_same_rowVersion_on_approve_and_publish()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("p05-rep-qa01-owner",
            "System.StoreSettings", "Inventory.ViewCosts", "Sales.ApproveBelowCostOffer");

        var partner = await env.Retail.Partners.CreateAsync(new PartnerRequest("Scope Partner", "01051112222",
            new DateOnly(2026, 1, 1), 30m, PartnerBasis.FinancedParts, LossSharingEnabled: false));
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("Scope Lock GPU", "New", 1, 1000m, 1200m));
        await env.Retail.PublishAsync(gpu);

        var now = env.Clock.GetUtcNow();
        using var draftRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض قفل النطاق", titleEn = "Scope Lock Offer",
            startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(4), priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        Assert.Equal(HttpStatusCode.OK, draftRes.StatusCode);
        var draft = (await draftRes.Content.ReadFromJsonAsync<OfferView>())!;

        // 1. Missing/blank scopeHash MUST be rejected 400 BELOW_COST_PREVIEW_REQUIRED
        var stepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        using var missingHashRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Trying without preview hash", rowVersion = draft.RowVersion }, stepUp);
        Assert.Equal(HttpStatusCode.BadRequest, missingHashRes.StatusCode);
        Assert.Equal("BELOW_COST_PREVIEW_REQUIRED", (await missingHashRes.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        // 2. Preview at rowVersion=1, then change partner assignment ONLY (same rowVersion, same cost!) -> approve MUST reject 409 BELOW_COST_SCOPE_CHANGED
        var preview1 = (await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview"))!;
        Assert.False(preview1.HasPartnerFinancedUnits);
        Assert.False(preview1.AlreadyApproved);

        await using (var db = env.Database.CreateRetailContext())
        {
            var unit = await db.Units.SingleAsync(u => u.StockItemId == gpu.Id);
            unit.PartnerId = partner.Id;
            await db.SaveChangesAsync();
        }

        var stepUp2 = await env.StepUpHeadersAsync(owner, ownerEmail, stepUp[StepUpService.HeaderName]);
        using var partnerDriftApproveRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Stale after partner assignment", rowVersion = draft.RowVersion, scopeHash = preview1.ScopeHash }, stepUp2);
        Assert.Equal(HttpStatusCode.Conflict, partnerDriftApproveRes.StatusCode);
        Assert.Equal("BELOW_COST_SCOPE_CHANGED", (await partnerDriftApproveRes.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        // 3. Reload preview -> shows partner warning; approve with fresh scopeHash succeeds!
        var preview2 = (await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview"))!;
        Assert.True(preview2.HasPartnerFinancedUnits);
        Assert.NotEqual(preview1.ScopeHash, preview2.ScopeHash);

        var stepUp3 = await env.StepUpHeadersAsync(owner, ownerEmail, stepUp2[StepUpService.HeaderName]);
        using var approveRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Approved with partner visibility", rowVersion = draft.RowVersion, scopeHash = preview2.ScopeHash }, stepUp3);
        Assert.Equal(HttpStatusCode.OK, approveRes.StatusCode);
        var approved = (await approveRes.Content.ReadFromJsonAsync<OfferView>())!;

        // Preview right after approval shows AlreadyApproved = true (even though rowVersion incremented!)
        var previewAfterApprove = (await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview"))!;
        Assert.True(previewAfterApprove.AlreadyApproved);
        Assert.Equal(approved.RowVersion, previewAfterApprove.RowVersion);

        // 4. Restock AFTER approval (same offer rowVersion!) -> AlreadyApproved flips false & /publish MUST reject 409 BELOW_COST_SCOPE_CHANGED
        await env.Retail.StockItems.RestockAsync(gpu.Id, new RestockRequest(1, 1100m, "Post-Approval Restock"));
        var previewAfterRestock = (await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview"))!;
        Assert.False(previewAfterRestock.AlreadyApproved);
        Assert.Equal(2, previewAfterRestock.TotalAffectedUnits);
        Assert.Equal(300m, previewAfterRestock.TotalMaxExposure);

        using var driftPubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{approved.Id}/publish",
            new { rowVersion = approved.RowVersion });
        Assert.Equal(HttpStatusCode.Conflict, driftPubRes.StatusCode);
        Assert.Equal("BELOW_COST_SCOPE_CHANGED", (await driftPubRes.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        // 5. Re-approve with fresh preview -> publish now succeeds 200!
        var stepUp4 = await env.StepUpHeadersAsync(owner, ownerEmail, stepUp3[StepUpService.HeaderName]);
        using var reApproveRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{approved.Id}/approve-below-cost",
            new { reason = "Re-approved covering restocked unit", rowVersion = approved.RowVersion, scopeHash = previewAfterRestock.ScopeHash }, stepUp4);
        Assert.Equal(HttpStatusCode.OK, reApproveRes.StatusCode);
        var reApproved = (await reApproveRes.Content.ReadFromJsonAsync<OfferView>())!;

        using var finalPubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{reApproved.Id}/publish",
            new { rowVersion = reApproved.RowVersion });
        Assert.Equal(HttpStatusCode.OK, finalPubRes.StatusCode);
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // Package 2: P05-QA-02 — Online Order Confirmation Cost & Below-Cost Guard
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task P05_QA_02_online_confirmation_handles_concurrent_restock_cost_rise_coupon_isolation_and_retry_cleanly()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("p05-rep-qa02-owner",
            "System.StoreSettings", "Inventory.ViewCosts", "Sales.ApproveBelowCostOffer", "Sales.ApproveOrder", "Sales.ViewOrders");
        var (owner2, _, _) = await env.SignedInAsync("p05-rep-qa02-owner2", "Sales.ApproveOrder", "Sales.ViewOrders");
        // Re-sign in owner after creating owner2's role so both concurrent sessions share the latest RbacRevision.
        owner = env.NewClient();
        await TestSignIn.SignInAsync(owner, env.Factory.Services, ownerEmail);

        // --- Scenario A: Concurrent competing confirmations on 1 approved below-cost unit + 1 unapproved restock ---
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("Concurrent BelowCost GPU", "New", 1, 1000m, 1200m));
        await env.Retail.PublishAsync(gpu);
        Guid u1Id;
        await using (var db = env.Database.CreateRetailContext())
            u1Id = (await db.Units.SingleAsync(u => u.StockItemId == gpu.Id)).Id;

        var now = env.Clock.GetUtcNow();
        using var draftRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "تصفية متزامنة", titleEn = "Concurrent Clearance",
            startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3), priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 800m } }
        });
        var draft = (await draftRes.Content.ReadFromJsonAsync<OfferView>())!;
        var preview = (await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview"))!;
        var stepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        using var approveRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Clear U1 only", rowVersion = draft.RowVersion, scopeHash = preview.ScopeHash }, stepUp);
        var approved = (await approveRes.Content.ReadFromJsonAsync<OfferView>())!;
        using var pubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{approved.Id}/publish", new { rowVersion = approved.RowVersion });
        Assert.Equal(HttpStatusCode.OK, pubRes.StatusCode);

        // Restock U2 (not approved!)
        env.Clock.Advance(TimeSpan.FromMinutes(1));
        await env.Retail.StockItems.RestockAsync(gpu.Id, new RestockRequest(1, 1000m, "Unapproved U2"));
        Guid u2Id;
        await using (var db = env.Database.CreateRetailContext())
            u2Id = (await db.Units.SingleAsync(u => u.StockItemId == gpu.Id && u.Id != u1Id)).Id;

        // Place 2 online orders while U1 is still Available (both priced at 800)
        using var o1Res = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Race Buyer 1", phone = "01052001111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery, termsAccepted = true,
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        var order1 = (await o1Res.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        using var o2Res = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Race Buyer 2", phone = "01052002222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery, termsAccepted = true,
            items = new[] { new { code = gpu.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        var order2 = (await o2Res.Content.ReadFromJsonAsync<CustomerOrderView>())!;

        // Confirm BOTH concurrently -> strictly 1 succeeds (200) and 1 fails (409 ORDER_CONFIRMATION_COST_CONFLICT)
        var tasks = new[]
        {
            TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order1.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = 1L }),
            TestSignIn.PostJsonAsync(owner2, $"/api/v1/admin/retail/orders/{order2.Id}/status", new { status = OrderStatus.Confirmed, rowVersion = 1L })
        };
        var results = await Task.WhenAll(tasks);
        using var r1 = results[0];
        using var r2 = results[1];
        Assert.Equal(1, results.Count(r => r.StatusCode == HttpStatusCode.OK));
        Assert.Equal(1, results.Count(r => r.StatusCode == HttpStatusCode.Conflict));

        var winnerId = r1.StatusCode == HttpStatusCode.OK ? order1.Id : order2.Id;
        var loserId = r1.StatusCode == HttpStatusCode.OK ? order2.Id : order1.Id;
        var loserRes = r1.StatusCode == HttpStatusCode.Conflict ? r1 : r2;
        var loserBody = await loserRes.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("ORDER_CONFIRMATION_COST_CONFLICT", loserBody.GetProperty("code").GetString());
        Assert.Equal(loserId, loserBody.GetProperty("orderId").GetGuid());
        Assert.DoesNotContain("1000", loserBody.GetProperty("title").GetString() ?? string.Empty);

        // Loser order remains untouched (Status=New, RowVersion=1, Subtotal=800, 0 components, no reservation), U2 stays Available
        await using (var db = env.Database.CreateRetailContext())
        {
            var loserOrder = await db.Orders.Include(o => o.Items).ThenInclude(i => i.Components).Include(o => o.Events)
                .SingleAsync(o => o.Id == loserId);
            Assert.Equal((OrderStatus.New, 1L, 800m, (DateTimeOffset?)null), (loserOrder.Status, loserOrder.RowVersion, loserOrder.Subtotal, loserOrder.ReservedUntilUtc));
            Assert.Empty(Assert.Single(loserOrder.Items).Components);
            Assert.Single(loserOrder.Events); // only OrderCreated

            var u1 = await db.Units.SingleAsync(u => u.Id == u1Id);
            var u2 = await db.Units.SingleAsync(u => u.Id == u2Id);
            Assert.Equal(UnitStatus.Sold, u1.Status);
            Assert.Equal(UnitStatus.Available, u2.Status);
        }

        // --- Scenario B: Cancel winner (releases U1) -> Retry confirming loser succeeds 200! ---
        using var cancelWinnerRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{winnerId}/status",
            new { status = OrderStatus.Cancelled, notes = "Customer cancelled", rowVersion = 2L });
        Assert.Equal(HttpStatusCode.OK, cancelWinnerRes.StatusCode);

        using var retryLoserRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{loserId}/status",
            new { status = OrderStatus.Confirmed, rowVersion = 1L });
        Assert.Equal(HttpStatusCode.OK, retryLoserRes.StatusCode);

        // --- Scenario C: Approved unit cost rises AFTER order placed -> confirmation rejects 409 ---
        var ssd = await env.Retail.ReceiveItemAsync(new ReceiptLine("Cost Rise SSD", "New", 1, 1000m, 1200m));
        await env.Retail.PublishAsync(ssd);
        using var ssdDraftRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "تصفية SSD", titleEn = "SSD Clearance",
            startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3), priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = ssd.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        var ssdDraft = (await ssdDraftRes.Content.ReadFromJsonAsync<OfferView>())!;
        var ssdPrev = (await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{ssdDraft.Id}/below-cost-preview"))!;
        var stepUp2 = await env.StepUpHeadersAsync(owner, ownerEmail, stepUp[StepUpService.HeaderName]);
        using var ssdAppRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{ssdDraft.Id}/approve-below-cost",
            new { reason = "Clear SSD", rowVersion = ssdDraft.RowVersion, scopeHash = ssdPrev.ScopeHash }, stepUp2);
        var ssdApp = (await ssdAppRes.Content.ReadFromJsonAsync<OfferView>())!;
        using var ssdPubRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{ssdApp.Id}/publish", new { rowVersion = ssdApp.RowVersion });
        Assert.Equal(HttpStatusCode.OK, ssdPubRes.StatusCode);

        using var ssdOrderRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "SSD Buyer", phone = "01052003333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery, termsAccepted = true,
            items = new[] { new { code = ssd.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        var ssdOrder = (await ssdOrderRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;

        // Raise unit cost 1000 -> 1300 before confirmation
        await using (var db = env.Database.CreateRetailContext())
        {
            var unit = await db.Units.SingleAsync(u => u.StockItemId == ssd.Id);
            unit.AcquisitionCost = 1300m;
            await db.SaveChangesAsync();
        }
        using var ssdConfirmRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{ssdOrder.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = 1L });
        Assert.Equal(HttpStatusCode.Conflict, ssdConfirmRes.StatusCode);
        Assert.Equal("ORDER_CONFIRMATION_COST_CONFLICT", (await ssdConfirmRes.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        // --- Scenario D: Normal offer + higher-cost restock + coupon isolation (no extra coupon consumption on 409) ---
        var ram = await env.Retail.ReceiveItemAsync(new ReceiptLine("Two Cost RAM", "New", 1, 800m, 1200m));
        await env.Retail.PublishAsync(ram);
        env.Clock.Advance(TimeSpan.FromMinutes(1));
        await env.Retail.StockItems.RestockAsync(ram.Id, new RestockRequest(1, 1050m, "Higher Cost Restock"));
        await env.Retail.Coupons.CreateAsync(new CouponInput("RAM200", "Ad", CouponDiscountKind.Amount, 200m, MaxUses: 2, OncePerCustomer: false, AllowWithOffers: true));

        // Order A & Order B both priced with coupon RAM200 (1200 - 200 = 1000 >= U1 cost 800, but < U2 cost 1050!)
        using var ramARes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "RAM A", phone = "01052004444", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery, termsAccepted = true,
            couponCode = "RAM200",
            items = new[] { new { code = ram.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, ramARes.StatusCode);
        var ramA = (await ramARes.Content.ReadFromJsonAsync<CustomerOrderView>())!;

        using var ramBRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "RAM B", phone = "01052005555", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery, termsAccepted = true,
            couponCode = "RAM200",
            items = new[] { new { code = ram.Code, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        Assert.Equal(HttpStatusCode.OK, ramBRes.StatusCode);
        var ramB = (await ramBRes.Content.ReadFromJsonAsync<CustomerOrderView>())!;

        // Confirm A -> claims U1 (cost 800 <= net 1000) -> 200 OK
        using var confirmRamA = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{ramA.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = 1L });
        Assert.Equal(HttpStatusCode.OK, confirmRamA.StatusCode);

        // Confirm B -> would claim U2 (cost 1050 > net 1000) -> 409 ORDER_CONFIRMATION_COST_CONFLICT!
        using var confirmRamB = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{ramB.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = 1L });
        Assert.Equal(HttpStatusCode.Conflict, confirmRamB.StatusCode);
        Assert.Equal("ORDER_CONFIRMATION_COST_CONFLICT", (await confirmRamB.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        await using (var db = env.Database.CreateRetailContext())
        {
            var activeCouponOrders = await db.Orders.CountAsync(o => o.CouponCode == "RAM200" && o.Status != OrderStatus.Cancelled);
            // Exactly 2 orders placed with RAM200; failed confirmation must NOT create any extra coupon consumption or ledger entry!
            Assert.Equal(2, activeCouponOrders);
            var ramBOrder = await db.Orders.Include(o => o.Items).ThenInclude(i => i.Components).SingleAsync(o => o.Id == ramB.Id);
            Assert.Equal((OrderStatus.New, 1000m), (ramBOrder.Status, ramBOrder.Subtotal));
            Assert.Empty(Assert.Single(ramBOrder.Items).Components);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // Package 3: P05-QA-03 — PC Builder Multi-Unit FIFO Offer Pricing Parity
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task P05_QA_03_builder_check_quote_and_cart_agree_across_valid_mixed_cost_and_partial_below_cost_multi_unit_offers()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("p05-rep-qa03-owner",
            "System.StoreSettings", "Inventory.ViewCosts", "Sales.ApproveBelowCostOffer");

        Guid ramCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var tax = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            ramCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("Rep RAM", "p05-rep-qa03-ram", null, null, null, 0, true, null, "RAM", ShowInBuilder: true))).Id;
        }

        // Case 1: Valid multi-unit offer (costs 800 & 850, price 1200, offer 900) -> qty=2 gets 1800 across check/quote/cart!
        var ramValid = await env.Retail.ReceiveItemAsync(new ReceiptLine("Valid 2x RAM", "New", 1, 800m, 1200m, ramCatId));
        await env.Retail.PublishAsync(ramValid);
        env.Clock.Advance(TimeSpan.FromMinutes(1));
        await env.Retail.StockItems.RestockAsync(ramValid.Id, new RestockRequest(1, 850m, "Batch 2"));

        // Case 2: Mixed-cost multi-unit offer (costs 800 & 950, price 1200, offer 900) -> qty=1 gets 900, qty=2 gets 2400!
        var ramMixed = await env.Retail.ReceiveItemAsync(new ReceiptLine("Mixed 2x RAM", "New", 1, 800m, 1200m, ramCatId));
        await env.Retail.PublishAsync(ramMixed);

        var now = env.Clock.GetUtcNow();
        using var offerRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض الرامات", titleEn = "RAM Offers",
            startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3), priority = 10,
            items = new[]
            {
                new { productId = ramValid.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m },
                new { productId = ramMixed.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m }
            }
        });
        var offer = (await offerRes.Content.ReadFromJsonAsync<OfferView>())!;
        using var pubOffer = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion });
        Assert.Equal(HttpStatusCode.OK, pubOffer.StatusCode);

        // Restock 2nd unit of ramMixed at cost 950 (> 900)
        env.Clock.Advance(TimeSpan.FromMinutes(1));
        await env.Retail.StockItems.RestockAsync(ramMixed.Id, new RestockRequest(1, 950m, "Higher Cost"));

        // Assert Case 1 (qty=2 valid -> 1800 everywhere)
        var checkValid = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new { parts = new[] { new { code = ramValid.Code, quantity = 2 } } })).Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        var quoteValid = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/quote", new { name = "Valid", parts = new[] { new { code = ramValid.Code, quantity = 2 } } })).Content.ReadFromJsonAsync<QuoteDocument>())!;
        var cartValid = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new { lines = new[] { new { code = ramValid.Code, quantity = 2, priceOption = OrderPriceOption.Alone } } })).Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal((1800m, 1800m, 1800m), (checkValid.Total, quoteValid.Quote.Total, cartValid.Subtotal));
        Assert.Equal(900m, Assert.Single(checkValid.Parts).OfferUnitPrice);

        // Assert Case 2 (qty=1 -> 900 everywhere; qty=2 -> 2400 everywhere!)
        var checkMixed1 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new { parts = new[] { new { code = ramMixed.Code, quantity = 1 } } })).Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        var quoteMixed1 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/quote", new { name = "Mixed 1", parts = new[] { new { code = ramMixed.Code, quantity = 1 } } })).Content.ReadFromJsonAsync<QuoteDocument>())!;
        var cartMixed1 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new { lines = new[] { new { code = ramMixed.Code, quantity = 1, priceOption = OrderPriceOption.Alone } } })).Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal((900m, 900m, 900m), (checkMixed1.Total, quoteMixed1.Quote.Total, cartMixed1.Subtotal));

        var checkMixed2 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new { parts = new[] { new { code = ramMixed.Code, quantity = 2 } } })).Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        var quoteMixed2 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/quote", new { name = "Mixed 2", parts = new[] { new { code = ramMixed.Code, quantity = 2 } } })).Content.ReadFromJsonAsync<QuoteDocument>())!;
        var cartMixed2 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new { lines = new[] { new { code = ramMixed.Code, quantity = 2, priceOption = OrderPriceOption.Alone } } })).Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal((2400m, 2400m, 2400m), (checkMixed2.Total, quoteMixed2.Quote.Total, cartMixed2.Subtotal));
        Assert.Null(Assert.Single(checkMixed2.Parts).OfferUnitPrice);

        // Case 3: Partial below-cost approval (U1 approved @ 800, U2 restocked unapproved @ 1000) -> qty=1 = 800, qty=2 = 2400 everywhere!
        var ramBelow = await env.Retail.ReceiveItemAsync(new ReceiptLine("Partial BelowCost RAM", "New", 1, 1000m, 1200m, ramCatId));
        await env.Retail.PublishAsync(ramBelow);
        using var bcDraftRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "تصفية رام", titleEn = "RAM Clearance",
            startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3), priority = 10, allowBelowCostDraft = true,
            items = new[] { new { productId = ramBelow.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 800m } }
        });
        var bcDraft = (await bcDraftRes.Content.ReadFromJsonAsync<OfferView>())!;
        var bcPrev = (await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{bcDraft.Id}/below-cost-preview"))!;
        var stepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        using var bcAppRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{bcDraft.Id}/approve-below-cost",
            new { reason = "Clear 1 RAM stick", rowVersion = bcDraft.RowVersion, scopeHash = bcPrev.ScopeHash }, stepUp);
        var bcApp = (await bcAppRes.Content.ReadFromJsonAsync<OfferView>())!;
        using var bcPub = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{bcApp.Id}/publish", new { rowVersion = bcApp.RowVersion });
        Assert.Equal(HttpStatusCode.OK, bcPub.StatusCode);

        env.Clock.Advance(TimeSpan.FromMinutes(1));
        await env.Retail.StockItems.RestockAsync(ramBelow.Id, new RestockRequest(1, 1000m, "Unapproved Batch"));

        var checkBc1 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new { parts = new[] { new { code = ramBelow.Code, quantity = 1 } } })).Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        var quoteBc1 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/quote", new { name = "BC 1", parts = new[] { new { code = ramBelow.Code, quantity = 1 } } })).Content.ReadFromJsonAsync<QuoteDocument>())!;
        var cartBc1 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new { lines = new[] { new { code = ramBelow.Code, quantity = 1, priceOption = OrderPriceOption.Alone } } })).Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal((800m, 800m, 800m), (checkBc1.Total, quoteBc1.Quote.Total, cartBc1.Subtotal));

        var checkBc2 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/check", new { parts = new[] { new { code = ramBelow.Code, quantity = 2 } } })).Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        var quoteBc2 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/builder/quote", new { name = "BC 2", parts = new[] { new { code = ramBelow.Code, quantity = 2 } } })).Content.ReadFromJsonAsync<QuoteDocument>())!;
        var cartBc2 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new { lines = new[] { new { code = ramBelow.Code, quantity = 2, priceOption = OrderPriceOption.Alone } } })).Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal((2400m, 2400m, 2400m), (checkBc2.Total, quoteBc2.Quote.Total, cartBc2.Subtotal));
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // Package 4: P05-QA-04 & OBS-02 — Cart Split Stock Reduction + InBuild/WithBoard Flag Hygiene
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task P05_QA_04_and_OBS_02_cart_preserves_reasons_separately_and_together_and_does_not_flag_withBoard_on_pure_inBuild_loss()
    {
        await using var env = await Env.StartAsync(fixture);
        Guid boardCatId, ramCatId, cpuCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var tax = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            cpuCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("Rep4 CPU", "p05-rep-qa04-cpu", null, null, null, 0, true, null, "CPU", ShowInBuilder: true))).Id;
            boardCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("Rep4 Board", "p05-rep-qa04-board", null, null, null, 1, true, null, "BOARD", ShowInBuilder: true))).Id;
            ramCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("Rep4 RAM", "p05-rep-qa04-ram", null, null, null, 2, true, null, "RAM", ShowInBuilder: true))).Id;
        }

        // 2 Boards, 2 RAM (WithBoard = 850, Alone = 1000), 10% coupon
        var board = await env.Retail.ReceiveItemAsync(new ReceiptLine("Rep4 Board", "New", 2, 1000m, 2000m, boardCatId));
        var ram = await env.Retail.ReceiveItemAsync(new ReceiptLine("Rep4 RAM", "New", 2, 500m, 800m, ramCatId, WithBoardExtra: 50m, AloneExtra: 200m));
        var wbOnlyRam = await env.Retail.ReceiveItemAsync(new ReceiptLine("Rep4 WB-Only RAM", "New", 2, 500m, 800m, ramCatId, WithBoardExtra: 50m, AloneExtra: 200m));
        var inBuildCpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("Rep4 InBuild+WB CPU", "New", 2, 1500m, 2500m, cpuCatId));
        foreach (var item in new[] { board, ram, wbOnlyRam, inBuildCpu })
            await env.Retail.PublishAsync(item);

        // Configure wbOnlyRam (Alone=false, WithBoard=true, InBuild=true) and inBuildCpu (Alone=false, WithBoard=true, InBuild=true)
        foreach (var target in new[] { wbOnlyRam, inBuildCpu })
        {
            var loaded = await env.Retail.StockItems.GetAsync(target.Id, false, false);
            await env.Retail.StockItems.UpdateAsync(target.Id, new StockItemUpdate(
                loaded.ModelName, loaded.CategoryId, loaded.BrandId, loaded.ProductId, loaded.Price,
                loaded.WithBoardExtra, loaded.AloneExtra, loaded.WarrantyLabel, loaded.WarrantyMonths,
                loaded.HasBox, loaded.IsHidden, loaded.InternalNote, loaded.Specs, loaded.RowVersion,
                PriceOptions: new ItemPriceOptions(Alone: false, WithBoard: true, InBuild: true)));
        }

        await env.Retail.Coupons.CreateAsync(new CouponInput("CART10", "Ad", CouponDiscountKind.Percent, 10m, OncePerCustomer: false, AllowWithOffers: true));

        // 1. Stock reduction ALONE (2 boards cover all 2 available RAM, requested 3 -> QuantityReduced ONLY, no split, no WithBoardConditionLost)
        var redOnly = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new object[]
            {
                new { code = board.Code, quantity = 2, priceOption = OrderPriceOption.Alone },
                new { code = ram.Code, quantity = 3, priceOption = OrderPriceOption.WithBoard, expectedUnitPrice = 850m }
            }
        })).Content.ReadFromJsonAsync<CartEvaluationView>())!;
        var redRam = Assert.Single(redOnly.Lines, l => l.Code == ram.Code);
        Assert.Equal((2, 3, OrderPriceOption.WithBoard), (redRam.Quantity, redRam.RequestedQuantity, redRam.PriceOption));
        Assert.Contains(CartChangeReason.QuantityReduced, redRam.Reasons);
        Assert.DoesNotContain(CartChangeReason.WithBoardConditionLost, redRam.Reasons);
        Assert.False(redOnly.WithBoardConditionLost);

        // 2. Partial WithBoard split ALONE (1 board, requested 2 RAM <= available 2 -> split 1+1, no QuantityReduced)
        var splitOnly = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new object[]
            {
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = ram.Code, quantity = 2, priceOption = OrderPriceOption.WithBoard, expectedUnitPrice = 850m }
            }
        })).Content.ReadFromJsonAsync<CartEvaluationView>())!;
        var splitRam = splitOnly.Lines.Where(l => l.Code == ram.Code).ToList();
        Assert.Equal((2, 2, 2), (splitRam.Count, splitRam.Sum(l => l.Quantity), splitRam.Sum(l => l.RequestedQuantity)));
        Assert.DoesNotContain(splitRam, l => l.Reasons.Contains(CartChangeReason.QuantityReduced));
        Assert.Contains(splitRam, l => l.PriceOption == OrderPriceOption.Alone
            && l.Reasons.Contains(CartChangeReason.WithBoardConditionLost)
            && l.Reasons.Contains(CartChangeReason.PriceChanged));
        Assert.True(splitOnly.WithBoardConditionLost);

        // 3. BOTH stock cap (3 -> 2) AND partial WithBoard split (1 board -> 1 WB @ 850 + 1 Alone @ 1000) + 10% coupon:
        // No doubling of quantity (total RAM qty = 2), RequestedQuantity sum = 3, subtotal = (2000 + 850 + 1000) * 0.9 = 3465!
        var both = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            couponCode = "CART10",
            lines = new object[]
            {
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = ram.Code, quantity = 3, priceOption = OrderPriceOption.WithBoard, expectedUnitPrice = 850m }
            }
        })).Content.ReadFromJsonAsync<CartEvaluationView>())!;
        var bothRam = both.Lines.Where(l => l.Code == ram.Code).ToList();
        Assert.Equal(2, bothRam.Count);
        Assert.Equal(2, bothRam.Sum(l => l.Quantity));
        Assert.Equal(3, bothRam.Sum(l => l.RequestedQuantity));
        Assert.Equal(3850m, both.ItemsSubtotalBeforeCoupon); // 2000 + 850 + 1000 (no doubled quantity)
        Assert.Equal(385m, both.CouponDiscount);             // 10% of 3850 (no doubled discount)
        Assert.Equal(3465m, both.Subtotal);
        var aloneSlice = bothRam.Single(l => l.PriceOption == OrderPriceOption.Alone);
        Assert.Contains(CartChangeReason.QuantityReduced, aloneSlice.Reasons);
        Assert.Contains(CartChangeReason.WithBoardConditionLost, aloneSlice.Reasons);
        Assert.Contains(CartChangeReason.PriceChanged, aloneSlice.Reasons);

        // 4. BOTH stock cap (3 -> 2) AND partial WithBoard when Alone=false (1 kept WithBoard + 1 removed RemovedWithBoardOnly):
        // Surviving line keeps QuantityReduced & sum of RequestedQuantity (surviving + removed) == 3!
        var bothNoAlone = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new object[]
            {
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = wbOnlyRam.Code, quantity = 3, priceOption = OrderPriceOption.WithBoard, expectedUnitPrice = 850m }
            }
        })).Content.ReadFromJsonAsync<CartEvaluationView>())!;
        var keptWb = Assert.Single(bothNoAlone.Lines, l => l.Code == wbOnlyRam.Code);
        var remWb = Assert.Single(bothNoAlone.RemovedLines, l => l.Code == wbOnlyRam.Code);
        Assert.Equal(1, keptWb.Quantity);
        Assert.Equal(3, keptWb.RequestedQuantity + remWb.RequestedQuantity);
        Assert.Contains(CartChangeReason.QuantityReduced, keptWb.Reasons);
        Assert.Equal(CartChangeReason.RemovedWithBoardOnly, remWb.Reason);
        Assert.True(bothNoAlone.WithBoardConditionLost);

        // 5. OBS-02: Pure InBuild loss when Alone=false, WithBoard=true, and NO motherboard in cart:
        // Must remove as RemovedBundleOnly with BundleConditionLost=true and WithBoardConditionLost=FALSE!
        var obs02 = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            lines = new object[]
            {
                new { code = inBuildCpu.Code, quantity = 1, priceOption = OrderPriceOption.InBuild, expectedUnitPrice = 2500m }
            }
        })).Content.ReadFromJsonAsync<CartEvaluationView>())!;
        var removedBundle = Assert.Single(obs02.RemovedLines);
        Assert.Equal(CartChangeReason.RemovedBundleOnly, removedBundle.Reason);
        Assert.True(obs02.BundleConditionLost);
        Assert.False(obs02.WithBoardConditionLost);
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // Package 5: Approved Financial Policies (P05-FIN-01, P05-FIN-02, P05-FIN-03)
    // ═══════════════════════════════════════════════════════════════════════════════

    [Fact]
    public async Task P05_FIN_01_store_absorbs_below_cost_promotional_loss_for_partner_unit_while_preserving_regular_loss_sharing()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("p05-rep-fin01-owner",
            "System.StoreSettings", "Inventory.ViewCosts", "Sales.ApproveBelowCostOffer", "Sales.OverrideMinimumPrice",
            "Sales.CreatePOS", "Sales.ApproveOrder", "Sales.CompleteOrder", "Sales.ProcessReturn", "Sales.ViewOrders", "Sales.ViewCustomerContact", "Finance.Disburse", "Finance.ViewVaults");

        var partner = await env.Retail.Partners.CreateAsync(new PartnerRequest("FIN01 Partner", "01053001111",
            new DateOnly(2026, 1, 1), 40m, PartnerBasis.FinancedParts, LossSharingEnabled: true));
        var promoGpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("FIN01 Promo GPU", "New", 1, 1000m, 1300m, PartnerId: partner.Id));
        var regularGpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("FIN01 Regular Loss GPU", "New", 1, 1000m, 1300m, PartnerId: partner.Id));
        await env.Retail.PublishAsync(promoGpu);
        await env.Retail.PublishAsync(regularGpu);

        // 1. Approve & publish below-cost offer (900 < cost 1000) on promoGpu
        var now = env.Clock.GetUtcNow();
        using var draftRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض ترويجي بخسارة", titleEn = "Promotional Loss Offer",
            startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3), priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = promoGpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        });
        var draft = (await draftRes.Content.ReadFromJsonAsync<OfferView>())!;
        var preview = (await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview"))!;
        Assert.True(preview.HasPartnerFinancedUnits);
        var stepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        using var appRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Store absorbs promo loss", rowVersion = draft.RowVersion, scopeHash = preview.ScopeHash }, stepUp);
        var approved = (await appRes.Content.ReadFromJsonAsync<OfferView>())!;
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{approved.Id}/publish", new { rowVersion = approved.RowVersion })).StatusCode);

        // 1a. POS preview for partner-financed promo unit MUST show 0 partner share (NOT -40!)
        using var posPrevRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/preview", new
        {
            customer = new { name = "FIN01 Buyer", phone = "01053002222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = promoGpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } }
        });
        var posPrev = (await posPrevRes.Content.ReadFromJsonAsync<PosPreview>())!;
        Assert.Equal(0m, Assert.Single(posPrev.PartnerShares!).Amount);

        // 1b. Complete sale of promoGpu -> store absorbs full -100 loss; partner earning Amount == 0, ZERO PartnerAdjustment!
        using var sellPromo = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "FIN01 Buyer", phone = "01053002222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = promoGpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 900m } },
            confirm = true
        });
        var promoOrder = (await sellPromo.Content.ReadFromJsonAsync<OrderView>())!;
        var pp1 = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{promoOrder.Id}/status", new { status = OrderStatus.Preparing, rowVersion = promoOrder.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        var pp2 = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{promoOrder.Id}/status", new { status = OrderStatus.Delivered, rowVersion = pp1.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{promoOrder.Id}/complete", new { rowVersion = pp2.RowVersion })).StatusCode);

        await using (var db = env.Database.CreateRetailContext())
        {
            var promoEarning = await db.PartnerEarnings.SingleAsync(e => e.OrderId == promoOrder.Id && e.PartnerId == partner.Id);
            Assert.Equal((-100m, 0m, EarningStatus.Outstanding), (promoEarning.GrossProfit, promoEarning.Amount, promoEarning.Status));
            Assert.Empty(await db.PartnerAdjustments.Where(a => a.PartnerEarningId == promoEarning.Id).ToListAsync());
        }

        // 1c. Return of promoGpu leaves partner clean with zero adjustments
        var promoLine = Assert.Single(promoOrder.Items);
        var promoUnitId = Assert.Single(promoLine.Components).UnitId;
        var retOpen = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = promoOrder.Id, orderItemId = promoLine.Id, unitId = promoUnitId, refundAmount = 900m, reason = "Customer return"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, retOpen, "OK")).StatusCode);
        await using (var db = env.Database.CreateRetailContext())
            Assert.Empty(await db.PartnerAdjustments.Where(a => a.PartnerId == partner.Id).ToListAsync());

        // 2. Regular (non-below-cost-offer) manual loss sale on regularGpu -> MUST keep existing LossSharingEnabled (-40 adjustment)!
        using var sellReg = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "FIN01 Reg Buyer", phone = "01053003333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = regularGpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone, salePrice = 900m } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 900m } },
            confirm = true
        });
        Assert.Equal(HttpStatusCode.OK, sellReg.StatusCode);
        var regOrder = (await sellReg.Content.ReadFromJsonAsync<OrderView>())!;
        var rp1 = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{regOrder.Id}/status", new { status = OrderStatus.Preparing, rowVersion = regOrder.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        var rp2 = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{regOrder.Id}/status", new { status = OrderStatus.Delivered, rowVersion = rp1.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{regOrder.Id}/complete", new { rowVersion = rp2.RowVersion })).StatusCode);

        await using (var db = env.Database.CreateRetailContext())
        {
            var regEarning = await db.PartnerEarnings.SingleAsync(e => e.OrderId == regOrder.Id && e.PartnerId == partner.Id);
            Assert.Equal((-100m, -40m, EarningStatus.Reversed), (regEarning.GrossProfit, regEarning.Amount, regEarning.Status));
            var regAdj = await db.PartnerAdjustments.SingleAsync(a => a.PartnerEarningId == regEarning.Id);
            Assert.Equal((-40m, AdjustmentStatus.Open), (regAdj.Amount, regAdj.Status));
        }
    }

    [Fact]
    public async Task P05_FIN_02_partial_returns_breaking_MinOrderTotal_WithBoard_and_InBuild_refund_exact_net_without_repricing_clawback_or_double_refund()
    {
        await using var env = await Env.StartAsync(fixture);
        var (admin, _, adminEmail) = await env.SignedInAsync("p05-rep-fin02-admin",
            "System.StoreSettings", "Sales.ApproveOrder", "Sales.CompleteOrder", "Sales.CreatePOS",
            "Sales.ViewOrders", "Sales.ProcessReturn", "Sales.ViewCustomerContact", "Finance.VerifyPayment", "Finance.Disburse", "Finance.ViewVaults");

        Guid cpuCatId, boardCatId, ramCatId;
        using (var scope = env.Factory.Services.CreateScope())
        {
            var tax = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            cpuCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("FIN02 CPU", "p05-fin02-cpu", null, null, null, 0, true, null, "CPU", ShowInBuilder: true))).Id;
            boardCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("FIN02 Board", "p05-fin02-board", null, null, null, 1, true, null, "BOARD", ShowInBuilder: true))).Id;
            ramCatId = (await tax.SaveCategoryAsync(null, new CategoryInput("FIN02 RAM", "p05-fin02-ram", null, null, null, 2, true, null, "RAM", ShowInBuilder: true))).Id;
        }

        var cpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("FIN02 CPU", "New", 5, 1000m, 2000m, cpuCatId, AloneExtra: 500m));
        var board = await env.Retail.ReceiveItemAsync(new ReceiptLine("FIN02 Board", "New", 5, 800m, 1500m, boardCatId, AloneExtra: 300m));
        var ram = await env.Retail.ReceiveItemAsync(new ReceiptLine("FIN02 RAM", "New", 5, 400m, 700m, ramCatId, WithBoardExtra: 100m, AloneExtra: 300m));
        foreach (var item in new[] { cpu, board, ram })
            await env.Retail.PublishAsync(item);

        // Helper: confirm -> pay in full -> prepare -> deliver -> complete an online order
        async Task<OrderView> DeliverAndCompleteOnlineAsync(Guid orderId, decimal total)
        {
            var c = (await (await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{orderId}/status", new { status = OrderStatus.Confirmed, rowVersion = 1L })).Content.ReadFromJsonAsync<OrderView>())!;
            var paid = (await (await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{orderId}/payments", new { method = OrderPaymentMethod.Cash, amount = total, rowVersion = c.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
            var prep = (await (await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{orderId}/status", new { status = OrderStatus.Preparing, rowVersion = paid.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
            var deliv = (await (await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{orderId}/status", new { status = OrderStatus.Delivered, rowVersion = prep.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
            var comp = (await (await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/retail/orders/{orderId}/complete", new { rowVersion = deliv.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
            return comp;
        }

        // --- Case 1: Partial return breaking coupon MinOrderTotal ---
        // MinOrderTotal = 2000, 10% coupon: Board (Alone 1800) + RAM (Alone 1000) = 2800 -> coupon 280 -> Board net = 1620, RAM net = 900, Total = 2520
        await env.Retail.Coupons.CreateAsync(new CouponInput("MIN2K10", "Ad", CouponDiscountKind.Percent, 10m, MinOrderTotal: 2000m, OncePerCustomer: false, AllowWithOffers: true));
        var minOrderPlaced = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "FIN02 Min Buyer", phone = "01054001111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery, termsAccepted = true,
            couponCode = "MIN2K10",
            items = new[]
            {
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = ram.Code, quantity = 1, priceOption = OrderPriceOption.Alone }
            }
        })).Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(2520m, minOrderPlaced.Subtotal);
        var minOrder = await DeliverAndCompleteOnlineAsync(minOrderPlaced.Id, 2520m);

        // Return Board (remaining RAM is only 1000 < MinOrderTotal 2000!):
        // Over-net refund (1621) rejected 400; exact net paid (1620) succeeds; RAM line stays untouched (1000 - 100 = 900); duplicate return rejected 409!
        var minBoardLine = minOrder.Items.Single(i => i.StockItemId == board.Id);
        var minBoardUnitId = Assert.Single(minBoardLine.Components).UnitId;
        Assert.Equal(HttpStatusCode.BadRequest, (await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/retail/returns", new
        {
            orderId = minOrder.Id, orderItemId = minBoardLine.Id, unitId = minBoardUnitId, refundAmount = 1621m, reason = "Over net"
        })).StatusCode);

        var minRet = (await (await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/retail/returns", new
        {
            orderId = minOrder.Id, orderItemId = minBoardLine.Id, unitId = minBoardUnitId, refundAmount = 1620m, reason = "Exact net"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(admin, adminEmail, minRet, "Restock")).StatusCode);

        // Double refund / duplicate return blocked 409
        Assert.Equal(HttpStatusCode.Conflict, (await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/retail/returns", new
        {
            orderId = minOrder.Id, orderItemId = minBoardLine.Id, unitId = minBoardUnitId, refundAmount = 1620m, reason = "Duplicate"
        })).StatusCode);

        await using (var db = env.Database.CreateRetailContext())
        {
            var persisted = await db.Orders.Include(o => o.Items).ThenInclude(i => i.Components).SingleAsync(o => o.Id == minOrder.Id);
            Assert.Equal((2520m, 1620m), (persisted.PaidAmount, persisted.RefundedAmount));
            var ramLine = persisted.Items.Single(i => i.StockItemId == ram.Id);
            Assert.Equal((1000m, 100m), (ramLine.LineTotal, ramLine.DiscountAmount)); // untouched, NO clawback!
        }

        // --- Case 2: Partial return of Motherboard breaking WithBoard 1:1 ---
        // Board (Alone 1800) + RAM (WithBoard 800, instead of Alone 1000) -> Total = 2600
        var wbOrderPlaced = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "FIN02 WB Buyer", phone = "01054002222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery, termsAccepted = true,
            items = new[]
            {
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.Alone },
                new { code = ram.Code, quantity = 1, priceOption = OrderPriceOption.WithBoard }
            }
        })).Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(2600m, wbOrderPlaced.Subtotal);
        var wbOrder = await DeliverAndCompleteOnlineAsync(wbOrderPlaced.Id, 2600m);
        var wbBoardLine = wbOrder.Items.Single(i => i.StockItemId == board.Id);
        var wbBoardUnitId = Assert.Single(wbBoardLine.Components).UnitId;
        var wbRet = (await (await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/retail/returns", new
        {
            orderId = wbOrder.Id, orderItemId = wbBoardLine.Id, unitId = wbBoardUnitId, refundAmount = 1800m, reason = "Return board"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(admin, adminEmail, wbRet, "Restock")).StatusCode);

        await using (var db = env.Database.CreateRetailContext())
        {
            var persisted = await db.Orders.Include(o => o.Items).SingleAsync(o => o.Id == wbOrder.Id);
            Assert.Equal((2600m, 1800m), (persisted.PaidAmount, persisted.RefundedAmount));
            var ramLine = persisted.Items.Single(i => i.StockItemId == ram.Id);
            Assert.Equal((800m, 0m), (ramLine.LineTotal, ramLine.DiscountAmount)); // stays 800, NOT repriced to 1000!
        }

        // --- Case 3: Partial return of Motherboard breaking InBuild (CPU+BOARD) ---
        // CPU (InBuild 2000) + Board (InBuild 1500) + RAM (InBuild 700) -> Total = 4200
        var ibOrderPlaced = (await (await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "FIN02 IB Buyer", phone = "01054003333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup, paymentMethod = OrderPaymentMethod.CashOnDelivery, termsAccepted = true,
            items = new[]
            {
                new { code = cpu.Code, quantity = 1, priceOption = OrderPriceOption.InBuild },
                new { code = board.Code, quantity = 1, priceOption = OrderPriceOption.InBuild },
                new { code = ram.Code, quantity = 1, priceOption = OrderPriceOption.InBuild }
            }
        })).Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(4200m, ibOrderPlaced.Subtotal);
        var ibOrder = await DeliverAndCompleteOnlineAsync(ibOrderPlaced.Id, 4200m);
        var ibBoardLine = ibOrder.Items.Single(i => i.StockItemId == board.Id);
        var ibBoardUnitId = Assert.Single(ibBoardLine.Components).UnitId;
        var ibRet = (await (await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/retail/returns", new
        {
            orderId = ibOrder.Id, orderItemId = ibBoardLine.Id, unitId = ibBoardUnitId, refundAmount = 1500m, reason = "Return board from build"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(admin, adminEmail, ibRet, "Restock")).StatusCode);

        await using (var db = env.Database.CreateRetailContext())
        {
            var persisted = await db.Orders.Include(o => o.Items).SingleAsync(o => o.Id == ibOrder.Id);
            Assert.Equal((4200m, 1500m), (persisted.PaidAmount, persisted.RefundedAmount));
            Assert.Equal(2000m, persisted.Items.Single(i => i.StockItemId == cpu.Id).LineTotal); // stays 2000, NOT repriced to 2500!
            Assert.Equal(700m, persisted.Items.Single(i => i.StockItemId == ram.Id).LineTotal);  // stays 700, NOT repriced to 1000!
        }
    }

    [Fact]
    public async Task P05_FIN_03_sale_fixed_commission_accrues_only_when_completed_and_fully_paid_even_on_below_cost_offer_and_reverses_on_return()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInOwnerAsync("p05-rep-fin03-owner");

        // Receive 3 units @ cost 1000, regular price 1300
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("FIN03 Commission GPU", "New", 3, 1000m, 1300m));
        await env.Retail.PublishAsync(gpu);
        List<Guid> unitIds;
        await using (var db = env.Database.CreateRetailContext())
            unitIds = await db.Units.Where(u => u.StockItemId == gpu.Id).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Select(u => u.Id).ToListAsync();

        // Create beneficiary + agreements:
        // - SaleFixedAmount 50 EGP on all 3 units
        // - SaleNetPercent 5% + PurchaseProfitPercent 10% on unit[0] (MUST NOT change or accrue here per P05-FIN-03!)
        var sellerRep = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "Sales Rep Ali", "01055001111")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        foreach (var uid in unitIds)
        {
            var agRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
                new ItemCommissionAgreementRequest(sellerRep.Id, null, null, uid, CommissionBasis.SaleFixedAmount, null, 50m));
            Assert.Equal(HttpStatusCode.Created, agRes.StatusCode);
        }
        // Attach percentage agreements to unit[0] to prove they remain untouched by P05-FIN-03
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(sellerRep.Id, null, null, unitIds[0], CommissionBasis.SaleNetPercent, 5m))).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(sellerRep.Id, null, null, unitIds[0], CommissionBasis.PurchaseProfitPercent, 10m))).StatusCode);

        // Owner approves & publishes below-cost offer = 900 (< cost 1000) covering all 3 units!
        var now = env.Clock.GetUtcNow();
        var draft = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض تصفية مع عمولة ثابتة", titleEn = "Clearance With Fixed Commission",
            startsAtUtc = now.AddMinutes(-5), endsAtUtc = now.AddHours(3), priority = 5, allowBelowCostDraft = true,
            items = new[] { new { productId = gpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 900m } }
        })).Content.ReadFromJsonAsync<OfferView>())!;
        var prev = (await owner.GetFromJsonAsync<OfferBelowCostImpactView>($"/api/v1/admin/content/offers/{draft.Id}/below-cost-preview"))!;
        var stepUp = await env.StepUpHeadersAsync(owner, ownerEmail);
        var approved = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{draft.Id}/approve-below-cost",
            new { reason = "Clearance for FIN03 test", rowVersion = draft.RowVersion, scopeHash = prev.ScopeHash }, stepUp)).Content.ReadFromJsonAsync<OfferView>())!;
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/content/offers/{approved.Id}/publish", new { rowVersion = approved.RowVersion })).StatusCode);

        // --- Unit 1: Partial payment & Delivered (NOT Completed+Paid) -> 0 accrual! Then Paid+Completed -> 50 accrued (even below cost)! Then Return BEFORE payout -> Reversed! ---
        var order1 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "FIN03 Buyer 1", phone = "01055002222", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 400m } }, // partial payment!
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(900m, order1.Subtotal);
        var o1Prep = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order1.Id}/status", new { status = OrderStatus.Preparing, rowVersion = order1.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        var o1Deliv = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order1.Id}/status", new { status = OrderStatus.Delivered, rowVersion = o1Prep.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;

        // Partial payment + Delivered -> 0 accrued!
        var stmtBeforeComplete = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{sellerRep.Id}/statement"))!;
        Assert.Equal(0m, stmtBeforeComplete.AccruedTotal);

        // Collect remaining 500 (now Paid, still Delivered -> STILL 0 accrued until Completed!)
        var o1Paid = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order1.Id}/payments", new { method = OrderPaymentMethod.Cash, amount = 500m, rowVersion = o1Deliv.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        var stmtPaidNotCompleted = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{sellerRep.Id}/statement"))!;
        Assert.Equal(0m, stmtPaidNotCompleted.AccruedTotal);

        // Complete order1 -> NOW BOTH Completed AND Paid -> strictly 50 EGP SaleFixedAmount accrues (NOT SaleNetPercent or PurchaseProfitPercent)!
        var o1Comp = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order1.Id}/complete", new { rowVersion = o1Paid.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        // Idempotent retry on already-completed order MUST NOT double-accrue!
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order1.Id}/complete", new { rowVersion = o1Comp.RowVersion })).StatusCode);

        var stmtAfterOrder1 = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{sellerRep.Id}/statement"))!;
        Assert.Equal((50m, 50m, 0m, 0m), (stmtAfterOrder1.AccruedTotal, stmtAfterOrder1.OutstandingTotal, stmtAfterOrder1.PaidTotal, stmtAfterOrder1.ReversedTotal));
        var fixedAccrual = Assert.Single(stmtAfterOrder1.Entries);
        Assert.Equal((CommissionBasis.SaleFixedAmount, CommissionSourceEventType.OrderCompleted, 50m, 900m),
            (fixedAccrual.Basis, fixedAccrual.SourceEventType, fixedAccrual.Amount, fixedAccrual.BasisAmount));

        // Customer return of Unit 1 BEFORE payout -> automatically reversed (Outstanding drops 50 -> 0)!
        var o1Line = Assert.Single(order1.Items);
        var o1UnitId = Assert.Single(o1Line.Components).UnitId;
        var ret1 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = order1.Id, orderItemId = o1Line.Id, unitId = o1UnitId, refundAmount = 900m, reason = "Return before commission payout"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, ret1, "Restocked")).StatusCode);

        var stmtAfterRet1 = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{sellerRep.Id}/statement"))!;
        Assert.Equal((0m, 50m, 0m), (stmtAfterRet1.OutstandingTotal, stmtAfterRet1.ReversedTotal, stmtAfterRet1.PendingAfterPayoutReviewTotal));
        Assert.Contains(stmtAfterRet1.Entries, e => e.EntryType == CommissionEntryType.Reversal && e.SourceEventType == CommissionSourceEventType.CustomerReturn && e.Amount == -50m);

        // --- Unit 2: Completed with WAIVED payment (NOT fully collected!) -> MUST accrue 0! ---
        var order2 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "FIN03 Waived Buyer", phone = "01055003333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!;
        var stepUp2 = await env.StepUpHeadersAsync(owner, ownerEmail, stepUp[StepUpService.HeaderName]);
        using var waiveRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order2.Id}/payment/waive",
            new { reason = "Store gift", rowVersion = order2.RowVersion }, stepUp2);
        Assert.Equal(HttpStatusCode.OK, waiveRes.StatusCode);
        var o2Waived = (await waiveRes.Content.ReadFromJsonAsync<OrderView>())!;
        var o2Prep = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order2.Id}/status", new { status = OrderStatus.Preparing, rowVersion = o2Waived.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        var o2Deliv = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order2.Id}/status", new { status = OrderStatus.Delivered, rowVersion = o2Prep.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order2.Id}/complete", new { rowVersion = o2Deliv.RowVersion })).StatusCode);

        var stmtAfterWaived = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{sellerRep.Id}/statement"))!;
        Assert.Equal(0m, stmtAfterWaived.OutstandingTotal); // Waived did NOT accrue SaleFixedAmount!

        // --- Unit 3: Completed+Paid -> Pay out 50 -> Customer return AFTER payout -> preserves payout & flags ReversedAfterPayoutReview! ---
        var order3 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "FIN03 Paid Return Buyer", phone = "01055004444", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 900m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!;
        var o3Prep = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order3.Id}/status", new { status = OrderStatus.Preparing, rowVersion = order3.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        var o3Deliv = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order3.Id}/status", new { status = OrderStatus.Delivered, rowVersion = o3Prep.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order3.Id}/complete", new { rowVersion = o3Deliv.RowVersion })).StatusCode);

        var cashAccount = await env.Retail.AccountAsync(MoneyAccountKind.Cash);
        await using (var db = env.Database.CreateRetailContext())
        {
            var acct = await db.MoneyAccounts.SingleAsync(a => a.Id == cashAccount.Id);
            acct.OpeningBalance = 10_000m;
            await db.SaveChangesAsync();
        }
        var today = BusinessDay.Today(env.Clock, TimeZoneInfo.Utc);
        var payoutRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/commissions/beneficiaries/{sellerRep.Id}/payouts",
            new CommissionPayoutRequest(50m, MoneyAccountKind.Cash, cashAccount.Id, today, "FIN03-PAY", "Paid fixed commission", "fin03-payout-1"));
        Assert.Equal(HttpStatusCode.Created, payoutRes.StatusCode);

        var o3Line = Assert.Single(order3.Items);
        var o3UnitId = Assert.Single(o3Line.Components).UnitId;
        var ret3 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = order3.Id, orderItemId = o3Line.Id, unitId = o3UnitId, refundAmount = 900m, reason = "Return after commission payout"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, ret3, "Restocked")).StatusCode);

        var stmtAfterPaidReturn = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{sellerRep.Id}/statement"))!;
        Assert.Equal((50m, 50m, 0m), (stmtAfterPaidReturn.PaidTotal, stmtAfterPaidReturn.PendingAfterPayoutReviewTotal, stmtAfterPaidReturn.OutstandingTotal));
        Assert.Contains(stmtAfterPaidReturn.Entries, e => e.EntryType == CommissionEntryType.Reversal
            && e.Status == CommissionEntryStatus.ReversedAfterPayoutReview
            && e.SourceEventType == CommissionSourceEventType.CustomerReturn
            && e.Amount == -50m);
    }

    // ═══════════════════════════════════════════════════════════════════════════════
    // Repair-02: P05-REVERIFY-01 & P05-REVERIFY-02 — SaleFixedAmount Return & Resale Hardening
    // ═══════════════════════════════════════════════════════════════════════════════

    private static async Task<OrderView> GetAdminOrderAsync(HttpClient client, Guid orderId) =>
        (await client.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{orderId}"))!.Order;

    private static async Task<OrderView> DeliverPosOrderAsync(HttpClient client, OrderView confirmed)
    {
        var prepRes = await TestSignIn.PostJsonAsync(client, $"/api/v1/admin/retail/orders/{confirmed.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = confirmed.RowVersion });
        Assert.Equal(HttpStatusCode.OK, prepRes.StatusCode);
        var current = (await prepRes.Content.ReadFromJsonAsync<OrderView>())!;
        if (confirmed.FulfillmentMethod == OrderFulfillment.Delivery)
        {
            var shipRes = await TestSignIn.PostJsonAsync(client, $"/api/v1/admin/retail/orders/{current.Id}/status",
                new { status = OrderStatus.Shipped, rowVersion = current.RowVersion });
            Assert.Equal(HttpStatusCode.OK, shipRes.StatusCode);
            current = (await shipRes.Content.ReadFromJsonAsync<OrderView>())!;
        }
        var delivRes = await TestSignIn.PostJsonAsync(client, $"/api/v1/admin/retail/orders/{current.Id}/status",
            new { status = OrderStatus.Delivered, rowVersion = current.RowVersion });
        Assert.Equal(HttpStatusCode.OK, delivRes.StatusCode);
        return (await delivRes.Content.ReadFromJsonAsync<OrderView>())!;
    }

    [Fact]
    public async Task P05_REVERIFY_01_return_inspected_before_order_completion_accrues_only_unreturned_units_and_preserves_rejected_returns()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("p05-rep02-rv01-owner",
            "Sales.CreatePOS", "Sales.ApproveOrder", "Sales.CompleteOrder", "Sales.ProcessReturn",
            "Sales.ViewOrders", "Sales.ViewCustomerContact", "Finance.VerifyPayment", "Finance.ViewReports",
            "Finance.ManageExpenses", "Inventory.ViewCosts", "Finance.Disburse", "Finance.ViewVaults");

        // --- Case 1A: Partial return inspected BEFORE order completion (Reverify_06a exact scenario) ---
        var gpuPartial = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV01 Partial GPU", "New", 2, 800m, 1000m));
        await env.Retail.PublishAsync(gpuPartial);
        List<Guid> partialUnits;
        await using (var db = env.Database.CreateRetailContext())
            partialUnits = await db.Units.Where(u => u.StockItemId == gpuPartial.Id).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Select(u => u.Id).ToListAsync();

        var repPartial = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV01 Partial Rep", "01060001111")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        foreach (var uid in partialUnits)
        {
            Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
                new ItemCommissionAgreementRequest(repPartial.Id, null, null, uid, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);
        }

        var orderPartial = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV01 Buyer A", phone = "01060001112", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuPartial.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 2000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!;
        var delivPartial = await DeliverPosOrderAsync(owner, orderPartial);
        var partialLine = Assert.Single(delivPartial.Items);
        var returnedUnitId = partialLine.Components[0].UnitId;
        var keptUnitId = partialLine.Components[1].UnitId;

        var ret1 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = delivPartial.Id, orderItemId = partialLine.Id, unitId = returnedUnitId, refundAmount = 1000m, reason = "Returned before completion"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, ret1, "Back to stock")).StatusCode);

        // Must NOT create any reversal for a commission that was never accrued
        var stmtBeforeComplete = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repPartial.Id}/statement"))!;
        Assert.Equal((0m, 0m, 0m, 0), (stmtBeforeComplete.AccruedTotal, stmtBeforeComplete.ReversedTotal, stmtBeforeComplete.OutstandingTotal, stmtBeforeComplete.EntriesTotalCount));

        // Reload fresh rowVersion and complete order -> strictly 50 EGP for keptUnitId ONLY (NOT 100!)
        var freshPartial = await GetAdminOrderAsync(owner, delivPartial.Id);
        Assert.Equal(PaymentStatus.Paid, freshPartial.PaymentStatus);
        var compPartialRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshPartial.Id}/complete", new { rowVersion = freshPartial.RowVersion });
        Assert.Equal(HttpStatusCode.OK, compPartialRes.StatusCode);
        var compPartial = (await compPartialRes.Content.ReadFromJsonAsync<OrderView>())!;

        // Idempotent retry on completed order MUST NOT duplicate accrual
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{compPartial.Id}/complete", new { rowVersion = compPartial.RowVersion })).StatusCode);

        var stmtAfterPartial = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repPartial.Id}/statement"))!;
        Assert.Equal((50m, 50m, 50m, 0m, 1),
            (stmtAfterPartial.AccruedTotal, stmtAfterPartial.OutstandingTotal, stmtAfterPartial.PayableBalance, stmtAfterPartial.ReversedTotal, stmtAfterPartial.EntriesTotalCount));
        var onlyEntry = Assert.Single(stmtAfterPartial.Entries);
        Assert.Equal((keptUnitId, 50m, CommissionEntryType.Accrual, CommissionEntryStatus.Accrued),
            (onlyEntry.UnitId, onlyEntry.Amount, onlyEntry.EntryType, onlyEntry.Status));

        // --- Case 1B-i: Full return (100% refunded -> PaymentStatus=Refunded) before completion -> Complete rejected 409, 0 entries ---
        var gpuFullRef = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV01 Full Refund GPU", "New", 2, 800m, 1000m));
        await env.Retail.PublishAsync(gpuFullRef);
        List<Guid> fullRefUnits;
        await using (var db = env.Database.CreateRetailContext())
            fullRefUnits = await db.Units.Where(u => u.StockItemId == gpuFullRef.Id).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Select(u => u.Id).ToListAsync();

        var repFull = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV01 Full Rep", "01060001121")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        foreach (var uid in fullRefUnits)
        {
            Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
                new ItemCommissionAgreementRequest(repFull.Id, null, null, uid, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);
        }

        var orderFullRef = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV01 Buyer B1", phone = "01060001122", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuFullRef.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 2000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!;
        var delivFullRef = await DeliverPosOrderAsync(owner, orderFullRef);
        var fullRefLine = Assert.Single(delivFullRef.Items);
        foreach (var comp in fullRefLine.Components)
        {
            var r = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
            {
                orderId = delivFullRef.Id, orderItemId = fullRefLine.Id, unitId = comp.UnitId, refundAmount = 1000m, reason = "Full return"
            })).Content.ReadFromJsonAsync<ReturnView>())!;
            Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, r, "Restock")).StatusCode);
        }
        var freshFullRef = await GetAdminOrderAsync(owner, delivFullRef.Id);
        Assert.Equal(PaymentStatus.Refunded, freshFullRef.PaymentStatus);
        Assert.Equal(HttpStatusCode.Conflict, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshFullRef.Id}/complete",
            new { rowVersion = freshFullRef.RowVersion })).StatusCode);

        // --- Case 1B-ii: Full unit return on a Delivery order (DeliveryFee=100 keeps PaymentStatus=Paid!) -> Complete 200, STILL 0 accrued & 0 reversals ---
        var gpuFullDeliv = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV01 Full Delivery GPU", "New", 2, 800m, 1000m));
        await env.Retail.PublishAsync(gpuFullDeliv);
        List<Guid> fullDelivUnits;
        await using (var db = env.Database.CreateRetailContext())
            fullDelivUnits = await db.Units.Where(u => u.StockItemId == gpuFullDeliv.Id).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Select(u => u.Id).ToListAsync();
        foreach (var uid in fullDelivUnits)
        {
            Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
                new ItemCommissionAgreementRequest(repFull.Id, null, null, uid, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);
        }

        var orderFullDeliv = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV01 Buyer B2", phone = "01060001123", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "ALX", area = "Smouha", street = "Zaytoun St", building = "1" },
            deliveryFee = 100m,
            items = new[] { new { stockItemId = gpuFullDeliv.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 2100m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!;
        var delivFullDeliv = await DeliverPosOrderAsync(owner, orderFullDeliv);
        var fullDelivLine = Assert.Single(delivFullDeliv.Items);
        foreach (var comp in fullDelivLine.Components)
        {
            var r = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
            {
                orderId = delivFullDeliv.Id, orderItemId = fullDelivLine.Id, unitId = comp.UnitId, refundAmount = 1000m, reason = "Full units returned"
            })).Content.ReadFromJsonAsync<ReturnView>())!;
            Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, r, "Restock")).StatusCode);
        }
        var freshFullDeliv = await GetAdminOrderAsync(owner, delivFullDeliv.Id);
        Assert.Equal(PaymentStatus.Paid, freshFullDeliv.PaymentStatus);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshFullDeliv.Id}/complete",
            new { rowVersion = freshFullDeliv.RowVersion })).StatusCode);

        var stmtFull = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repFull.Id}/statement"))!;
        Assert.Equal((0m, 0m, 0m, 0m, 0),
            (stmtFull.AccruedTotal, stmtFull.OutstandingTotal, stmtFull.PayableBalance, stmtFull.ReversedTotal, stmtFull.EntriesTotalCount));

        // --- Case 1C: Rejected return BEFORE completion preserves unit eligibility -> both units accrue 100 EGP ---
        var gpuRej = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV01 Rejected GPU", "New", 2, 800m, 1000m));
        await env.Retail.PublishAsync(gpuRej);
        List<Guid> rejUnits;
        await using (var db = env.Database.CreateRetailContext())
            rejUnits = await db.Units.Where(u => u.StockItemId == gpuRej.Id).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Select(u => u.Id).ToListAsync();

        var repRej = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV01 Rejected Rep", "01060001131")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        foreach (var uid in rejUnits)
        {
            Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
                new ItemCommissionAgreementRequest(repRej.Id, null, null, uid, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);
        }

        var orderRej = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV01 Buyer C", phone = "01060001132", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuRej.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 2000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!;
        var delivRej = await DeliverPosOrderAsync(owner, orderRej);
        var rejLine = Assert.Single(delivRej.Items);
        var rejRet = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = delivRej.Id, orderItemId = rejLine.Id, unitId = rejLine.Components[0].UnitId, refundAmount = 1000m, reason = "Invalid claim"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/returns/{rejRet.Id}/reject",
            new { notes = "Customer damage; return rejected", rowVersion = rejRet.RowVersion })).StatusCode);

        var freshRej = await GetAdminOrderAsync(owner, delivRej.Id);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshRej.Id}/complete",
            new { rowVersion = freshRej.RowVersion })).StatusCode);

        var stmtRej = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repRej.Id}/statement"))!;
        Assert.Equal((100m, 100m, 100m, 0m, 2),
            (stmtRej.AccruedTotal, stmtRej.OutstandingTotal, stmtRej.PayableBalance, stmtRej.ReversedTotal, stmtRej.EntriesTotalCount));
    }

    [Fact]
    public async Task P05_REVERIFY_02_resold_returned_unit_never_renews_prior_agreement_across_pre_payout_post_payout_and_pre_completion_returns_while_allowing_new_explicit_agreement()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("p05-rep02-rv02-owner",
            "Sales.CreatePOS", "Sales.ApproveOrder", "Sales.CompleteOrder", "Sales.ProcessReturn",
            "Sales.ViewOrders", "Sales.ViewCustomerContact", "Finance.VerifyPayment", "Finance.Disburse",
            "Finance.ViewReports", "Finance.ManageExpenses", "Inventory.ViewCosts", "Finance.ViewVaults");

        var cashAccount = await env.Retail.AccountAsync(MoneyAccountKind.Cash);
        await using (var db = env.Database.CreateRetailContext())
        {
            var acct = await db.MoneyAccounts.SingleAsync(a => a.Id == cashAccount.Id);
            acct.OpeningBalance = 50_000m;
            await db.SaveChangesAsync();
        }
        var today = BusinessDay.Today(env.Clock, TimeZoneInfo.Utc);

        // --- Case 2A: Resale after Completed+Paid + Return BEFORE payout (Reverify_06b exact scenario) ---
        var gpuA = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV02 PrePayout GPU", "New", 1, 800m, 1000m));
        await env.Retail.PublishAsync(gpuA);
        Guid unitA;
        await using (var db = env.Database.CreateRetailContext())
            unitA = (await db.Units.SingleAsync(u => u.StockItemId == gpuA.Id)).Id;

        var repA = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV02 Rep A", "01060002111")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(repA.Id, null, null, unitA, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);

        var orderA1 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV02 Buyer A1", phone = "01060002112", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuA.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderA1.Id}/complete", new { rowVersion = orderA1.RowVersion })).StatusCode);

        var retA1 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = orderA1.Id, orderItemId = Assert.Single(orderA1.Items).Id, unitId = unitA, refundAmount = 1000m, reason = "Return before payout"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, retA1, "Restock")).StatusCode);

        // Resell unitA in orderA2 -> MUST NOT auto-renew old agreement (Outstanding = 0, Entries = 2)!
        var orderA2 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV02 Buyer A2", phone = "01060002113", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuA.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderA2.Id}/complete", new { rowVersion = orderA2.RowVersion })).StatusCode);

        var stmtA = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repA.Id}/statement"))!;
        Assert.Equal((50m, 50m, 0m, 0m, 0m, 2),
            (stmtA.AccruedTotal, stmtA.ReversedTotal, stmtA.OutstandingTotal, stmtA.PayableBalance, stmtA.PendingAfterPayoutReviewTotal, stmtA.EntriesTotalCount));

        // --- Case 2B: Resale after partial payout + return AFTER payout (ReversedAfterPayoutReview preserved, 0 new accrual) ---
        var gpuB = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV02 PostPayout GPU", "New", 1, 800m, 1000m));
        await env.Retail.PublishAsync(gpuB);
        Guid unitB;
        await using (var db = env.Database.CreateRetailContext())
            unitB = (await db.Units.SingleAsync(u => u.StockItemId == gpuB.Id)).Id;

        var repB = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "RV02 Broker B", "01060002121")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(repB.Id, null, null, unitB, CommissionBasis.SaleFixedAmount, null, 75m))).StatusCode);

        var orderB1 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV02 Buyer B1", phone = "01060002122", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuB.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderB1.Id}/complete", new { rowVersion = orderB1.RowVersion })).StatusCode);

        // Partial payout 30 of 75
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/commissions/beneficiaries/{repB.Id}/payouts",
            new CommissionPayoutRequest(30m, MoneyAccountKind.Cash, cashAccount.Id, today, "RV02-PAY-B", "Partial payout", "rv02-pay-b-1"))).StatusCode);

        var retB1 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = orderB1.Id, orderItemId = Assert.Single(orderB1.Items).Id, unitId = unitB, refundAmount = 1000m, reason = "Return after partial payout"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, retB1, "Restock")).StatusCode);

        // Resell unitB in orderB2 -> MUST NOT renew! Paid=30, Review=30, Reversed=45, Outstanding=0, Payable=0, Entries=2
        var orderB2 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV02 Buyer B2", phone = "01060002123", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuB.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderB2.Id}/complete", new { rowVersion = orderB2.RowVersion })).StatusCode);

        var stmtB = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repB.Id}/statement"))!;
        Assert.Equal((75m, 30m, 45m, 30m, 0m, 0m, 2),
            (stmtB.AccruedTotal, stmtB.PaidTotal, stmtB.ReversedTotal, stmtB.PendingAfterPayoutReviewTotal, stmtB.OutstandingTotal, stmtB.PayableBalance, stmtB.EntriesTotalCount));

        // --- Case 2C: Combined 01 + 02 — Return BEFORE completion (ZERO prior ledger entry!) then resale on FROZEN clock -> STILL 0! ---
        var gpuC = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV02 PreComplete Combo GPU", "New", 2, 800m, 1000m));
        await env.Retail.PublishAsync(gpuC);
        List<Guid> unitsC;
        await using (var db = env.Database.CreateRetailContext())
            unitsC = await db.Units.Where(u => u.StockItemId == gpuC.Id).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Select(u => u.Id).ToListAsync();

        var repC = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV02 Combo Rep C", "01060002131")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        foreach (var uid in unitsC)
        {
            Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
                new ItemCommissionAgreementRequest(repC.Id, null, null, uid, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);
        }

        var orderC1 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV02 Buyer C1", phone = "01060002132", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuC.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 2000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        var c1Line = Assert.Single(orderC1.Items);
        var returnedC = c1Line.Components[0].UnitId;
        var keptC = c1Line.Components[1].UnitId;

        var retC1 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = orderC1.Id, orderItemId = c1Line.Id, unitId = returnedC, refundAmount = 1000m, reason = "Returned before complete"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, retC1, "Restock")).StatusCode);

        var freshC1 = await GetAdminOrderAsync(owner, orderC1.Id);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshC1.Id}/complete", new { rowVersion = freshC1.RowVersion })).StatusCode);

        // Resell returnedC in orderC2 (clock STILL frozen!) -> MUST NOT accrue old agreement for returnedC!
        var orderC2 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV02 Buyer C2", phone = "01060002133", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuC.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        Assert.Equal(returnedC, Assert.Single(Assert.Single(orderC2.Items).Components).UnitId);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderC2.Id}/complete", new { rowVersion = orderC2.RowVersion })).StatusCode);

        var stmtC = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repC.Id}/statement"))!;
        Assert.Equal((50m, 50m, 50m, 0m, 1),
            (stmtC.AccruedTotal, stmtC.OutstandingTotal, stmtC.PayableBalance, stmtC.ReversedTotal, stmtC.EntriesTotalCount));
        Assert.Equal(keptC, Assert.Single(stmtC.Entries).UnitId);

        // --- Case 2D: Positive — Return unitA from orderA2, create TWO NEW explicit independent agreements (on frozen clock!), resell -> BOTH accrue; 2nd return stops auto-renewal on 3rd sale ---
        var retA2 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = orderA2.Id, orderItemId = Assert.Single(orderA2.Items).Id, unitId = unitA, refundAmount = 1000m, reason = "Return for explicit resale agreement test"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, retA2, "Restock")).StatusCode);

        var repD2 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "RV02 Independent Broker D2", "01060002141")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(repA.Id, null, null, unitA, CommissionBasis.SaleFixedAmount, null, 40m))).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(repD2.Id, null, null, unitA, CommissionBasis.SaleFixedAmount, null, 25m))).StatusCode);

        // Preview for unitA shows ONLY the new active agreements (40 + 25 = 65), NOT the closed 50!
        var previewRes = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements/preview",
            new CommissionPreviewRequest(null, unitA, 800m, 1000m, 0m, 0m));
        Assert.Equal(HttpStatusCode.OK, previewRes.StatusCode);
        Assert.Equal(65m, (await previewRes.Content.ReadFromJsonAsync<CommissionPreviewView>())!.TotalEstimatedObligation);

        var orderA3 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV02 Buyer A3", phone = "01060002142", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuA.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderA3.Id}/complete", new { rowVersion = orderA3.RowVersion })).StatusCode);

        var stmtAAfterNew = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repA.Id}/statement"))!;
        Assert.Equal((90m, 50m, 40m, 40m, 3),
            (stmtAAfterNew.AccruedTotal, stmtAAfterNew.ReversedTotal, stmtAAfterNew.OutstandingTotal, stmtAAfterNew.PayableBalance, stmtAAfterNew.EntriesTotalCount));
        var stmtD2 = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repD2.Id}/statement"))!;
        Assert.Equal((25m, 25m, 25m, 1), (stmtD2.AccruedTotal, stmtD2.OutstandingTotal, stmtD2.PayableBalance, stmtD2.EntriesTotalCount));

        // Return again on orderA3 -> reverses 40 & 25; resell in orderA4 -> 0 new accruals!
        var retA3 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = orderA3.Id, orderItemId = Assert.Single(orderA3.Items).Id, unitId = unitA, refundAmount = 1000m, reason = "Second return"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, retA3, "Restock")).StatusCode);
        var orderA4 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV02 Buyer A4", phone = "01060002143", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuA.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderA4.Id}/complete", new { rowVersion = orderA4.RowVersion })).StatusCode);

        var stmtAFinal = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repA.Id}/statement"))!;
        Assert.Equal((90m, 90m, 0m, 0m, 4), (stmtAFinal.AccruedTotal, stmtAFinal.ReversedTotal, stmtAFinal.OutstandingTotal, stmtAFinal.PayableBalance, stmtAFinal.EntriesTotalCount));
        var stmtD2Final = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repD2.Id}/statement"))!;
        Assert.Equal((25m, 25m, 0m, 0m, 2), (stmtD2Final.AccruedTotal, stmtD2Final.ReversedTotal, stmtD2Final.OutstandingTotal, stmtD2Final.PayableBalance, stmtD2Final.EntriesTotalCount));

        // --- Case 2E: Cancelled order before completion releases unit WITHOUT blocking original agreement on next sale ---
        var gpuE = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV02 Cancelled Order GPU", "New", 1, 800m, 1000m));
        await env.Retail.PublishAsync(gpuE);
        Guid unitE;
        await using (var db = env.Database.CreateRetailContext())
            unitE = (await db.Units.SingleAsync(u => u.StockItemId == gpuE.Id)).Id;

        var repE = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV02 Cancel Rep E", "01060002151")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(repE.Id, null, null, unitE, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);

        var orderE1 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV02 Buyer E1", phone = "01060002152", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuE.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderE1.Id}/status",
            new { status = OrderStatus.Cancelled, notes = "Customer cancelled before delivery", rowVersion = orderE1.RowVersion })).StatusCode);

        var orderE2 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV02 Buyer E2", phone = "01060002153", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuE.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderE2.Id}/complete", new { rowVersion = orderE2.RowVersion })).StatusCode);

        var stmtE = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repE.Id}/statement"))!;
        Assert.Equal((50m, 50m, 50m, 1), (stmtE.AccruedTotal, stmtE.OutstandingTotal, stmtE.PayableBalance, stmtE.EntriesTotalCount));
    }

    [Fact]
    public async Task P05_REVERIFY_01_and_02_purchase_line_multi_unit_agreement_isolates_returned_unit_preserves_other_units_and_keeps_other_bases_untouched()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("p05-rep02-line-owner",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Inventory.ViewCosts", "Inventory.ViewSerials",
            "Sales.CreatePOS", "Sales.ApproveOrder", "Sales.CompleteOrder", "Sales.ProcessReturn",
            "Sales.ViewOrders", "Sales.ViewCustomerContact", "Finance.VerifyPayment", "Finance.ViewReports", "Finance.ManageExpenses", "Finance.Disburse", "Finance.ViewVaults");

        var day = BusinessDay.Today(env.Clock, TimeZoneInfo.Utc);
        var seller = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/purchasing/sellers",
            new SellerRequest(SellerKind.Company, "RV Line Supplier", "01060003101", null, null, null, null, null)))
            .Content.ReadFromJsonAsync<SellerView>())!;
        var po = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/purchasing/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("RV Line Multi GPU", "New", 3, 800m, 1000m)], PayFromCash: false)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var lineId = Assert.Single(po.Lines).Id;

        var saleRep = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV Line Sales Rep", "01060003102")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        var buyBroker = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "RV Line Buy Broker", "01060003103")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;

        // Attach line-level SaleFixedAmount=50 + PurchaseNetPercent=2% (16/unit) + SaleNetPercent=5% + PurchaseProfitPercent=10%
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(saleRep.Id, po.Id, lineId, null, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(buyBroker.Id, po.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 2m))).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(saleRep.Id, po.Id, lineId, null, CommissionBasis.SaleNetPercent, 5m))).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(buyBroker.Id, po.Id, lineId, null, CommissionBasis.PurchaseProfitPercent, 10m))).StatusCode);

        var received = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/purchasing/purchases/{po.Id}/receive",
            new PurchaseReceiveRequest(po.RowVersion, "rv-line-rec-1")))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var stockItem = Assert.Single(received.Items.Items);
        Assert.Equal(3, stockItem.Units.Count);

        // PurchaseNetPercent accrued 3 * 16 = 48 on receipt; SaleFixedAmount = 0
        var brokerBefore = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{buyBroker.Id}/statement"))!;
        Assert.Equal((48m, 48m, 3), (brokerBefore.AccruedTotal, brokerBefore.OutstandingTotal, brokerBefore.EntriesTotalCount));

        // Order 1: sell 2 units (U1, U2), return & inspect U1 BEFORE completion -> Order 1 completion accrues ONLY 50 for U2!
        var order1 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV Line Buyer 1", phone = "01060003111", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = stockItem.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 2000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        var o1Line = Assert.Single(order1.Items);
        var u1 = o1Line.Components[0].UnitId;
        var u2 = o1Line.Components[1].UnitId;

        var ret1 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = order1.Id, orderItemId = o1Line.Id, unitId = u1, refundAmount = 1000m, reason = "Return U1 before completion"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, ret1, "Restock U1")).StatusCode);

        var freshO1 = await GetAdminOrderAsync(owner, order1.Id);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshO1.Id}/complete", new { rowVersion = freshO1.RowVersion })).StatusCode);

        var repAfterO1 = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{saleRep.Id}/statement"))!;
        Assert.Equal((50m, 50m, 0m, 1), (repAfterO1.AccruedTotal, repAfterO1.OutstandingTotal, repAfterO1.ReversedTotal, repAfterO1.EntriesTotalCount));
        Assert.Equal((u2, CommissionBasis.SaleFixedAmount), (Assert.Single(repAfterO1.Entries).UnitId, Assert.Single(repAfterO1.Entries).Basis));

        // Order 2: sell BOTH remaining available units (returned u1 + untouched u3!) -> u3 accrues 50 under the SAME line agreement, returned u1 accrues 0!
        var order2 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV Line Buyer 2", phone = "01060003112", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = stockItem.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 2000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        var o2Units = Assert.Single(order2.Items).Components.Select(c => c.UnitId).ToList();
        Assert.Contains(u1, o2Units);
        var u3 = o2Units.Single(id => id != u1);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order2.Id}/complete", new { rowVersion = order2.RowVersion })).StatusCode);

        var repAfterO2 = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{saleRep.Id}/statement"))!;
        Assert.Equal((100m, 100m, 100m, 0m, 2),
            (repAfterO2.AccruedTotal, repAfterO2.OutstandingTotal, repAfterO2.PayableBalance, repAfterO2.ReversedTotal, repAfterO2.EntriesTotalCount));
        Assert.Equal(new[] { u2, u3 }.OrderBy(x => x).ToArray(),
            repAfterO2.Entries.Select(e => e.UnitId!.Value).OrderBy(x => x).ToArray());
        Assert.DoesNotContain(repAfterO2.Entries, e => e.UnitId == u1);
        Assert.Contains(repAfterO2.Entries, e => e.UnitId == u2 && e.Amount == 50m);
        Assert.Contains(repAfterO2.Entries, e => e.UnitId == u3 && e.Amount == 50m);

        // Return u1 again from order2 -> explicitly attach NEW unit-level SaleFixedAmount=35 -> resell in order3 -> accrues 35 ONLY (NOT 50+35=85)!
        var ret2 = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = order2.Id, orderItemId = Assert.Single(order2.Items).Id, unitId = u1, refundAmount = 1000m, reason = "Return U1 again"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, ret2, "Restock U1")).StatusCode);

        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(saleRep.Id, null, null, u1, CommissionBasis.SaleFixedAmount, null, 35m))).StatusCode);

        var order3 = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV Line Buyer 3", phone = "01060003113", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = stockItem.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{order3.Id}/complete", new { rowVersion = order3.RowVersion })).StatusCode);

        var repAfterO3 = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{saleRep.Id}/statement"))!;
        Assert.Equal((135m, 135m, 135m, 0m, 3),
            (repAfterO3.AccruedTotal, repAfterO3.OutstandingTotal, repAfterO3.PayableBalance, repAfterO3.ReversedTotal, repAfterO3.EntriesTotalCount));
        Assert.Single(repAfterO3.Entries, e => e.UnitId == u1 && e.Amount == 35m && e.OrderId == order3.Id);

        // PurchaseNetPercent (48) & PurchaseProfitPercent (0) remain completely untouched by customer returns and completions!
        var brokerAfter = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{buyBroker.Id}/statement"))!;
        Assert.Equal((48m, 48m, 0m, 3), (brokerAfter.AccruedTotal, brokerAfter.OutstandingTotal, brokerAfter.ReversedTotal, brokerAfter.EntriesTotalCount));
        Assert.All(brokerAfter.Entries, e => Assert.Equal(CommissionBasis.PurchaseNetPercent, e.Basis));
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task P05_REVERIFY_03_inspection_and_payout_share_cash_without_deadlock_or_duplicate_posting(
        bool payoutFirst, bool insufficientCash)
    {
        await using var env = await Env.StartAsync(fixture);
        var (_, _, sellerEmail) = await env.SignedInAsync("rv03-seller",
            "Sales.CreatePOS", "Sales.ApproveOrder", "Sales.CompleteOrder", "Sales.ProcessReturn",
            "Sales.ViewOrders", "Sales.ViewCustomerContact", "Finance.VerifyPayment",
            "Finance.ViewReports", "Finance.ManageExpenses", "Inventory.ViewCosts", "Finance.Disburse", "Finance.ViewVaults");
        var (cashier, _, _) = await env.SignedInAsync("rv03-cashier", "Finance.Disburse", "Finance.ViewReports");
        // Provisioning the second role invalidates earlier sessions.
        var seller = env.NewClient();
        await TestSignIn.SignInAsync(seller, env.Factory.Services, sellerEmail);
        var cash = await env.Retail.AccountAsync(MoneyAccountKind.Cash);
        async Task SetOpeningAsync(decimal amount)
        {
            await using var db = env.Database.CreateRetailContext();
            (await db.MoneyAccounts.SingleAsync(a => a.Id == cash.Id)).OpeningBalance = amount;
            await db.SaveChangesAsync();
        }
        await SetOpeningAsync(insufficientCash ? 0m : 100m);
        var gpu = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV03 GPU", "New", 1, 800m, 1000m));
        await env.Retail.PublishAsync(gpu);
        Guid unitId;
        await using (var db = env.Database.CreateRetailContext())
            unitId = (await db.Units.SingleAsync(u => u.StockItemId == gpu.Id)).Id;

        const string retail = "/api/v1/admin/retail";
        const string beneficiaries = retail + "/commissions/beneficiaries";
        using var created = await TestSignIn.PostJsonAsync(seller, beneficiaries,
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "RV03 Broker", "01060003121"));
        var rep = (await created.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        using var agreement = await TestSignIn.PostJsonAsync(seller, retail + "/commissions/agreements",
            new ItemCommissionAgreementRequest(rep.Id, null, null, unitId, CommissionBasis.SaleFixedAmount, null, 50m));
        Assert.Equal(HttpStatusCode.Created, agreement.StatusCode);
        using var sold = await TestSignIn.PostJsonAsync(seller, retail + "/pos/sales", new
        {
            customer = new { name = "RV03 Buyer", phone = "01060003122", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpu.Id, quantity = 1, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1000m } },
            confirm = true
        });
        var order = await DeliverPosOrderAsync(seller, (await sold.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<OrderView>())!);
        using var complete = await TestSignIn.PostJsonAsync(seller, $"{retail}/orders/{order.Id}/complete", new { rowVersion = order.RowVersion });
        Assert.Equal(HttpStatusCode.OK, complete.StatusCode);
        using var opened = await TestSignIn.PostJsonAsync(seller, retail + "/returns", new
        {
            orderId = order.Id, orderItemId = Assert.Single(order.Items).Id, unitId, refundAmount = 1000m, reason = "Return during payout"
        });
        var ret = (await opened.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<ReturnView>())!;
        var payout = new CommissionPayoutRequest(50m, MoneyAccountKind.Cash, cash.Id,
            BusinessDay.Today(env.Clock, TimeZoneInfo.Utc), "RV03", "Concurrent payout", "rv03-pay-1");
        Task<HttpResponseMessage> Pay() => TestSignIn.PostJsonAsync(cashier, $"{beneficiaries}/{rep.Id}/payouts", payout);
        Task<HttpResponseMessage> Inspect() => env.InspectPaidReturnAsync(seller, sellerEmail, ret);
        async Task<CommissionStatementView> Read() =>
            (await seller.GetFromJsonAsync<CommissionStatementView>($"{beneficiaries}/{rep.Id}/statement"))!;
        Assert.Equal(50m, (await Read()).PayableBalance);

        // Hold cash in a third session until both HTTP transactions are waiting. This fixes
        // their order without relying on scheduler timing or a sleep between requests.
        await using var gate = env.Database.CreateRetailContext();
        await using var tx = await gate.Database.BeginTransactionAsync();
        await gate.Database.ExecuteSqlInterpolatedAsync($"SELECT 1 FROM money_accounts WHERE id = {cash.Id} FOR UPDATE");
        var first = payoutFirst ? Pay() : Inspect();
        await WaitForLockWaitersAsync(gate, 1, first);
        var second = payoutFirst ? Inspect() : Pay();
        await WaitForLockWaitersAsync(gate, 2, second);
        await tx.CommitAsync();
        var responses = await Task.WhenAll(first, second);
        using var payment = responses[payoutFirst ? 0 : 1];
        using var inspection = responses[payoutFirst ? 1 : 0];
        Assert.Equal(payoutFirst ? HttpStatusCode.Created : HttpStatusCode.BadRequest, payment.StatusCode);
        if (insufficientCash)
        {
            Assert.Equal(HttpStatusCode.Conflict, inspection.StatusCode);
            Assert.Equal(0m, (await Read()).PendingAfterPayoutReviewTotal);
            Assert.Equal(0m, (await GetAdminOrderAsync(seller, order.Id)).RefundedAmount);
            await SetOpeningAsync(100m);
            using var retry = await Inspect();
            Assert.Equal(HttpStatusCode.OK, retry.StatusCode);
        }
        else Assert.Equal(HttpStatusCode.OK, inspection.StatusCode);
        using var duplicate = await Inspect();
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        using var replay = await Pay();
        Assert.Equal(payment.StatusCode, replay.StatusCode);

        var statement = await Read();
        var paid = payoutFirst ? 50m : 0m;
        Assert.Equal((50m, paid, 50m - paid, paid, 0m, 0m, 2),
            (statement.AccruedTotal, statement.PaidTotal, statement.ReversedTotal, statement.PendingAfterPayoutReviewTotal,
                statement.OutstandingTotal, statement.PayableBalance, statement.EntriesTotalCount));
        Assert.Equal(1000m, (await GetAdminOrderAsync(seller, order.Id)).RefundedAmount);
        await using var check = env.Database.CreateRetailContext();
        var movements = await check.MoneyMovements.Where(m => m.AccountId == cash.Id).ToListAsync();
        Assert.Equal(-1000m, Assert.Single(movements, m => m.Source == MoneySource.Refund && m.SourceId == ret.Id).Amount);
        Assert.Equal(payoutFirst ? 1 : 0, movements.Count(m => m.Source == MoneySource.CommissionPayout));
        var opening = (await check.MoneyAccounts.SingleAsync(a => a.Id == cash.Id)).OpeningBalance;
        Assert.Equal(100m - paid, opening + movements.Sum(m => m.Amount));
    }

    private static async Task WaitForLockWaitersAsync(RetailDbContext db, int expected, Task<HttpResponseMessage> pending)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        while (true)
        {
            if (pending.IsCompleted)
                Assert.Fail($"Request finished before reaching lock {expected}: {(await pending).StatusCode}");
            await db.Database.ExecuteSqlRawAsync("SELECT pg_stat_clear_snapshot()", timeout.Token);
            var waiting = await db.Database.SqlQueryRaw<int>("""
                SELECT count(DISTINCT pid)::int AS "Value" FROM pg_locks
                WHERE NOT granted AND pid IN (SELECT pid FROM pg_stat_activity WHERE datname = current_database())
                """).SingleAsync(timeout.Token);
            if (waiting >= expected) return;
            await Task.Delay(20, timeout.Token);
        }
    }

    [Fact]
    public async Task P05_REVERIFY_interleaving_completion_inspection_rejection_collection_retries_and_atomicity()
    {
        await using var env = await Env.StartAsync(fixture);
        var (owner, _, ownerEmail) = await env.SignedInAsync("p05-rep02-int-owner",
            "Sales.CreatePOS", "Sales.ApproveOrder", "Sales.CompleteOrder", "Sales.ProcessReturn",
            "Sales.ViewOrders", "Sales.ViewCustomerContact", "Finance.VerifyPayment", "Finance.ViewReports",
            "Finance.ManageExpenses", "Inventory.ViewCosts", "Finance.Disburse", "Finance.ViewVaults");
        var (owner2, _, owner2Email) = await env.SignedInAsync("p05-rep02-int-owner2",
            "Sales.CompleteOrder", "Sales.ProcessReturn", "Sales.ViewOrders", "Finance.Disburse", "Finance.ViewVaults");
        owner = env.NewClient();
        await TestSignIn.SignInAsync(owner, env.Factory.Services, ownerEmail);

        // --- Case 4A: Return opened (PendingInspection) BEFORE Complete -> Complete defers pending unit -> Inspect leaves 0 reversals ---
        var gpuA = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV Int Pending-Inspect GPU", "New", 2, 800m, 1000m));
        await env.Retail.PublishAsync(gpuA);
        List<Guid> unitsA;
        await using (var db = env.Database.CreateRetailContext())
            unitsA = await db.Units.Where(u => u.StockItemId == gpuA.Id).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Select(u => u.Id).ToListAsync();

        var repA = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV Int Rep A", "01060004101")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        foreach (var uid in unitsA)
        {
            Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
                new ItemCommissionAgreementRequest(repA.Id, null, null, uid, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);
        }

        var orderA = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV Int Buyer A", phone = "01060004102", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuA.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 2000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        var lineA = Assert.Single(orderA.Items);
        var pendingUnitA = lineA.Components[0].UnitId;
        var keptUnitA = lineA.Components[1].UnitId;

        var retA = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = orderA.Id, orderItemId = lineA.Id, unitId = pendingUnitA, refundAmount = 1000m, reason = "Pending before complete"
        })).Content.ReadFromJsonAsync<ReturnView>())!;

        // Attaching a new agreement while unit is PendingInspection MUST be rejected 409!
        Assert.Equal(HttpStatusCode.Conflict, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
            new ItemCommissionAgreementRequest(repA.Id, null, null, pendingUnitA, CommissionBasis.SaleFixedAmount, null, 20m))).StatusCode);

        var freshA = await GetAdminOrderAsync(owner, orderA.Id);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshA.Id}/complete", new { rowVersion = freshA.RowVersion })).StatusCode);

        // While return is PendingInspection, only keptUnitA accrues (50); pendingUnitA is deferred (0)
        var stmtAPending = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repA.Id}/statement"))!;
        Assert.Equal((50m, 50m, 0m, 1), (stmtAPending.AccruedTotal, stmtAPending.OutstandingTotal, stmtAPending.ReversedTotal, stmtAPending.EntriesTotalCount));
        Assert.Equal(keptUnitA, Assert.Single(stmtAPending.Entries).UnitId);

        // Inspect return -> 0 reversal created for never-accrued pendingUnitA; balance stays 50!
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, retA, "Inspected after complete")).StatusCode);
        var stmtAInspected = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repA.Id}/statement"))!;
        Assert.Equal((50m, 50m, 50m, 0m, 1),
            (stmtAInspected.AccruedTotal, stmtAInspected.OutstandingTotal, stmtAInspected.PayableBalance, stmtAInspected.ReversedTotal, stmtAInspected.EntriesTotalCount));

        // --- Case 4B: Return opened (PendingInspection) BEFORE Complete -> Complete defers -> Reject AFTER Complete accrues pending unit atomically! ---
        var gpuB = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV Int Pending-Reject GPU", "New", 2, 800m, 1000m));
        await env.Retail.PublishAsync(gpuB);
        List<Guid> unitsB;
        await using (var db = env.Database.CreateRetailContext())
            unitsB = await db.Units.Where(u => u.StockItemId == gpuB.Id).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Select(u => u.Id).ToListAsync();

        var repB = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV Int Rep B", "01060004111")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        foreach (var uid in unitsB)
        {
            Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
                new ItemCommissionAgreementRequest(repB.Id, null, null, uid, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);
        }

        var orderB = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV Int Buyer B", phone = "01060004112", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuB.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 2000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        var lineB = Assert.Single(orderB.Items);
        var retB = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = orderB.Id, orderItemId = lineB.Id, unitId = lineB.Components[0].UnitId, refundAmount = 1000m, reason = "Will be rejected"
        })).Content.ReadFromJsonAsync<ReturnView>())!;

        var freshB = await GetAdminOrderAsync(owner, orderB.Id);
        var compB = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshB.Id}/complete", new { rowVersion = freshB.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal((50m, 1), ((await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repB.Id}/statement"))! is var sb1 ? (sb1.OutstandingTotal, sb1.EntriesTotalCount) : (0m, 0)));

        // Reject return after completion -> pending unit accrues 50 atomically (total 100, 2 entries)!
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/returns/{retB.Id}/reject",
            new { notes = "Rejected after completion", rowVersion = retB.RowVersion })).StatusCode);

        // Retry Complete after rejection MUST NOT duplicate!
        var freshBAfterRej = await GetAdminOrderAsync(owner, compB.Id);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshBAfterRej.Id}/complete", new { rowVersion = freshBAfterRej.RowVersion })).StatusCode);

        var stmtB = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repB.Id}/statement"))!;
        Assert.Equal((100m, 100m, 100m, 0m, 2),
            (stmtB.AccruedTotal, stmtB.OutstandingTotal, stmtB.PayableBalance, stmtB.ReversedTotal, stmtB.EntriesTotalCount));

        // --- Case 4C: Payment collection interleaved with partial return BEFORE completion ---
        var gpuC = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV Int Collect GPU", "New", 2, 800m, 1000m));
        await env.Retail.PublishAsync(gpuC);
        List<Guid> unitsC;
        await using (var db = env.Database.CreateRetailContext())
            unitsC = await db.Units.Where(u => u.StockItemId == gpuC.Id).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Select(u => u.Id).ToListAsync();

        var repC = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV Int Rep C", "01060004121")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        foreach (var uid in unitsC)
        {
            Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
                new ItemCommissionAgreementRequest(repC.Id, null, null, uid, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);
        }

        // Partial payment 1500 of 2000 -> Delivered -> Complete rejected 409 -> Return U1 (1000) & Inspect -> Pay remaining 500 -> Complete -> ONLY U2 accrues 50!
        var orderC = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV Int Buyer C", phone = "01060004122", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuC.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 1500m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        Assert.Equal(HttpStatusCode.Conflict, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{orderC.Id}/complete", new { rowVersion = orderC.RowVersion })).StatusCode);

        var lineC = Assert.Single(orderC.Items);
        var retC = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = orderC.Id, orderItemId = lineC.Id, unitId = lineC.Components[0].UnitId, refundAmount = 1000m, reason = "Partial return while partially paid"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        Assert.Equal(HttpStatusCode.OK, (await env.InspectPaidReturnAsync(owner, ownerEmail, retC, "Restock")).StatusCode);

        var freshC1 = await GetAdminOrderAsync(owner, orderC.Id);
        var paidC = (await (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshC1.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 500m, rowVersion = freshC1.RowVersion })).Content.ReadFromJsonAsync<OrderView>())!;
        Assert.Equal(PaymentStatus.Paid, paidC.PaymentStatus);

        // Still Delivered -> 0 accrued before completion!
        var stmtCBeforeComp = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repC.Id}/statement"))!;
        Assert.Equal((0m, 0), (stmtCBeforeComp.AccruedTotal, stmtCBeforeComp.EntriesTotalCount));

        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{paidC.Id}/complete", new { rowVersion = paidC.RowVersion })).StatusCode);
        var stmtCAfter = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repC.Id}/statement"))!;
        Assert.Equal((50m, 50m, 50m, 0m, 1),
            (stmtCAfter.AccruedTotal, stmtCAfter.OutstandingTotal, stmtCAfter.PayableBalance, stmtCAfter.ReversedTotal, stmtCAfter.EntriesTotalCount));
        Assert.Equal(lineC.Components[1].UnitId, Assert.Single(stmtCAfter.Entries).UnitId);

        // --- Case 4D: Concurrent Complete + Inspect & Concurrent Complete x2 -> deterministic atomic result, zero duplicates ---
        var gpuD = await env.Retail.ReceiveItemAsync(new ReceiptLine("RV Int Race GPU", "New", 2, 800m, 1000m));
        await env.Retail.PublishAsync(gpuD);
        List<Guid> unitsD;
        await using (var db = env.Database.CreateRetailContext())
            unitsD = await db.Units.Where(u => u.StockItemId == gpuD.Id).OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).Select(u => u.Id).ToListAsync();

        var repD = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "RV Int Rep D", "01060004131")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        foreach (var uid in unitsD)
        {
            Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/commissions/agreements",
                new ItemCommissionAgreementRequest(repD.Id, null, null, uid, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);
        }

        var orderD = await DeliverPosOrderAsync(owner, (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/pos/sales", new
        {
            customer = new { name = "RV Int Buyer D", phone = "01060004132", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            items = new[] { new { stockItemId = gpuD.Id, quantity = 2, priceOption = OrderPriceOption.Alone } },
            payments = new[] { new { method = OrderPaymentMethod.Cash, amount = 2000m } },
            confirm = true
        })).Content.ReadFromJsonAsync<OrderView>())!);
        var lineD = Assert.Single(orderD.Items);
        var retD = (await (await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/retail/returns", new
        {
            orderId = orderD.Id, orderItemId = lineD.Id, unitId = lineD.Components[0].UnitId, refundAmount = 1000m, reason = "Concurrent inspect race"
        })).Content.ReadFromJsonAsync<ReturnView>())!;
        var freshD = await GetAdminOrderAsync(owner, orderD.Id);
        var refundCash = await env.Retail.AccountAsync(MoneyAccountKind.Cash);
        var refundHeaders = await AdminApiFactory.StepUpAsync(owner2, env.Factory, owner2Email);
        var inspection = new ReturnInspectRequest("New", "Race inspect", retD.RowVersion, refundCash.Id);

        var race = await Task.WhenAll(
            TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{freshD.Id}/complete", new { rowVersion = freshD.RowVersion }),
            TestSignIn.PostJsonAsync(owner2, $"/api/v1/admin/retail/returns/{retD.Id}/inspect", inspection, refundHeaders));
        using var compRaceRes = race[0];
        using var inspRaceRes = race[1];
        // Inspect checks return.RowVersion (always 200); Complete either succeeds (200) or loses RowVersion race (409 -> retry succeeds 200)
        Assert.Equal(HttpStatusCode.OK, inspRaceRes.StatusCode);
        if (compRaceRes.StatusCode == HttpStatusCode.Conflict)
        {
            var reloadedD = await GetAdminOrderAsync(owner, freshD.Id);
            Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{reloadedD.Id}/complete",
                new { rowVersion = reloadedD.RowVersion })).StatusCode);
        }
        else
        {
            Assert.Equal(HttpStatusCode.OK, compRaceRes.StatusCode);
        }

        // Concurrent double-complete on an already-completed order MUST remain 100% idempotent (0 duplicate accruals)
        var finalD = await GetAdminOrderAsync(owner, freshD.Id);
        var dupComplete = await Task.WhenAll(
            TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{finalD.Id}/complete", new { rowVersion = finalD.RowVersion }),
            TestSignIn.PostJsonAsync(owner2, $"/api/v1/admin/retail/orders/{finalD.Id}/complete", new { rowVersion = finalD.RowVersion }));
        foreach (var r in dupComplete) { Assert.Equal(HttpStatusCode.OK, r.StatusCode); r.Dispose(); }

        var stmtD = (await owner.GetFromJsonAsync<CommissionStatementView>($"/api/v1/admin/retail/commissions/beneficiaries/{repD.Id}/statement"))!;
        Assert.Equal((50m, 50m, 50m, 0m, 1),
            (stmtD.AccruedTotal, stmtD.OutstandingTotal, stmtD.PayableBalance, stmtD.ReversedTotal, stmtD.EntriesTotalCount));
        Assert.Equal(lineD.Components[1].UnitId, Assert.Single(stmtD.Entries).UnitId);
    }
}
