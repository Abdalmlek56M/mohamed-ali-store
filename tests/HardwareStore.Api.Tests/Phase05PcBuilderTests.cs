using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Common.Domain.Paging;
using HardwareStore.Common.Infrastructure.Audit;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.PcBuilder;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;
using static HardwareStore.Api.Tests.RetailReceipts;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 05 Package 4: PC Builder (P05-BUG-14 active offer parity & price drift, P05-BUG-15 RequiresBuild conflict,
/// P05-BUG-17 missing/punctuation/0W spec safety & warning vs conflict, P05-BUG-18 FromBuild stock cap,
/// P05-BUG-19 stale category resilience, enum validation, private/public isolation & custom moderation permissions).
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase05PcBuilderTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string Root = "/api/v1/builder";

    private sealed class Env(OwnerBootstrapDatabase database, IdentityLoginApiFactory factory, MutableTimeProvider clock) : IAsyncDisposable
    {
        private readonly List<HttpClient> _clients = [];
        public OwnerBootstrapDatabase Database { get; } = database;
        public IdentityLoginApiFactory Factory { get; } = factory;
        public MutableTimeProvider Clock { get; } = clock;
        public RetailTestServices Retail { get; } = database.CreateRetailServices(clock);
        public HttpClient Anonymous => NewClient();
        public Guid BootstrapActorId { get; private set; }
        public Dictionary<string, Guid> Categories { get; } = [];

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
                services.RemoveAll<IDbContextFactory<PcBuilderDbContext>>();
                services.AddAuditedDbContextFactory<PcBuilderDbContext>(database.ConnectionString);
                services.RemoveAll<IDbContextFactory<StorefrontDbContext>>();
                services.AddDbContextFactory<StorefrontDbContext>(options => options.UseNpgsql(database.ConnectionString));
            });

            var env = new Env(database, factory, clock);
            await env.BootstrapAsync();
            return env;
        }

        private async Task BootstrapAsync()
        {
            BootstrapActorId = await EmailCodeSignInTests.CreateAccountAsync(Database, "p05-bld-setup@example.test", verified: true, active: true,
                roleCode: "p05-bld-setup-role", "System.StoreSettings");
            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط والأحكام", "Terms and Conditions", "نص الشروط", "Terms body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true, BuildSharingEnabled = true }, current.RowVersion, BootstrapActorId);

            var taxonomy = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            var specs = scope.ServiceProvider.GetRequiredService<CategorySpecService>();
            SpecDefinition power = new("power_w", "Power", SpecType.Number, Unit: "W");
            SpecDefinition socket = new("socket", "Socket", SpecType.Choice, ["AM4", "AM5"], IsCompatibility: true);
            SpecDefinition gpuLen = new("gpu_length_mm", "GPU Length", SpecType.Number, Unit: "mm", IsCompatibility: true);
            SpecDefinition maxGpuLen = new("max_gpu_length_mm", "Max GPU Length", SpecType.Number, Unit: "mm", IsCompatibility: true);

            async Task<Guid> AddCatAsync(string code, SpecDefinition[] defs)
            {
                var cat = await taxonomy.SaveCategoryAsync(null, new CategoryInput(code, $"p05-{code.ToLowerInvariant()}-{Guid.NewGuid():N}"[..20],
                    null, null, null, 0, true, null, code, ShowInBuilder: true));
                await specs.SetSpecsAsync(cat.Id, defs, cat.RowVersion);
                return cat.Id;
            }

            Categories["CPU"] = await AddCatAsync("CPU", [socket, power]);
            Categories["BOARD"] = await AddCatAsync("BOARD", [socket, power]);
            Categories["RAM"] = await AddCatAsync("RAM", [power]);
            Categories["GPU"] = await AddCatAsync("GPU", [gpuLen, power]);
            Categories["CASE"] = await AddCatAsync("CASE", [maxGpuLen]);
            Categories["PSU"] = await AddCatAsync("PSU", [power]);
            Categories["SSD"] = await AddCatAsync("SSD", [power]);
        }

        public HttpClient NewClient()
        {
            var client = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(client);
            return client;
        }

        public async Task<StockItemAdminView> ItemAsync(string slot, string model, decimal inBuildPrice, decimal aloneExtra,
            int quantity = 3, Dictionary<string, string>? specs = null)
        {
            var item = await Retail.ReceiveItemAsync(new ReceiptLine(model, "New", quantity, inBuildPrice * 0.6m, inBuildPrice,
                Categories[slot], AloneExtra: aloneExtra, Specs: specs));
            await Retail.PublishAsync(item);
            return item;
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    [Fact]
    public async Task P05_BUG_14_builder_options_check_saved_quote_cart_and_checkout_agree_on_active_offers_and_detect_price_drift()
    {
        await using var env = await Env.StartAsync(fixture);
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-b-offer@example.test", verified: true, active: true,
            roleCode: "p05-b-offer-role", "System.StoreSettings");
        var admin = env.NewClient();
        await TestSignIn.SignInAsync(admin, env.Factory.Services, "p05-b-offer@example.test");

        var cpu = await env.ItemAsync("CPU", "Ryzen 5 Offer", 3000m, 600m, specs: new() { ["socket"] = "AM5", ["power_w"] = "65" });
        var board = await env.ItemAsync("BOARD", "B650 Offer", 2000m, 400m, specs: new() { ["socket"] = "AM5", ["power_w"] = "50" });
        var ram = await env.ItemAsync("RAM", "DDR5 Offer", 1000m, 200m, specs: new() { ["power_w"] = "15" });

        // Active offer: CPU 3000 -> 2600, RAM 1000 -> 850 (both above cost)
        var endsAt = env.Clock.GetUtcNow().AddMinutes(30);
        using var createOffer = await TestSignIn.PostJsonAsync(admin, "/api/v1/admin/content/offers", new
        {
            titleAr = "عرض التجميعة",
            titleEn = "Builder Offer",
            startsAtUtc = env.Clock.GetUtcNow().AddMinutes(-5),
            endsAtUtc = endsAt,
            priority = 10,
            items = new object[]
            {
                new { productId = cpu.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 2600m },
                new { productId = ram.Id, itemKind = OfferItemKind.StockItem, discountType = OfferDiscountType.FixedPrice, offerPrice = 850m }
            }
        });
        Assert.Equal(HttpStatusCode.OK, createOffer.StatusCode);
        var offer = (await createOffer.Content.ReadFromJsonAsync<OfferView>())!;
        await TestSignIn.PostJsonAsync(admin, $"/api/v1/admin/content/offers/{offer.Id}/publish", new { rowVersion = offer.RowVersion });

        object[] selected =
        [
            new { code = cpu.Code, quantity = 1 },
            new { code = board.Code, quantity = 1 },
            new { code = ram.Code, quantity = 1 }
        ];

        // 1. /options reports OfferPrice = 2600 on CPU when BOARD is chosen
        using var optRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/options", new
        {
            slot = "CPU",
            parts = new object[] { new { code = board.Code, quantity = 1 } }
        });
        Assert.Equal(HttpStatusCode.OK, optRes.StatusCode);
        var opts = (await optRes.Content.ReadFromJsonAsync<PagedResult<BuilderOptionView>>())!;
        var cpuOpt = Assert.Single(opts.Items, o => o.Item.Code == cpu.Code);
        Assert.Equal(2600m, cpuOpt.Item.OfferPrice);
        Assert.NotNull(cpuOpt.Item.OfferEndsAtUtc);

        // 2. /check agrees: 2600 + 2000 + 850 = 5450
        using var checkRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/check", new { parts = selected });
        Assert.Equal(HttpStatusCode.OK, checkRes.StatusCode);
        var eval = (await checkRes.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.True(eval.UsesBuildPrice);
        Assert.True(eval.CanOrder);
        Assert.Equal(5450m, eval.Total);
        var cpuPart = eval.Parts.Single(p => p.Item.Code == cpu.Code);
        Assert.Equal((2600m, 3000m, 2600m, offer.Id), (cpuPart.UnitPrice, cpuPart.OriginalUnitPrice, cpuPart.OfferUnitPrice, cpuPart.OfferId));

        // 3. /saved & GET /saved/{token} agree: 5450
        using var saveRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/saved", new { name = "Offer Rig", parts = selected });
        Assert.Equal(HttpStatusCode.OK, saveRes.StatusCode);
        var saved = (await saveRes.Content.ReadFromJsonAsync<SavedBuildView>())!;
        Assert.Equal(5450m, saved.Evaluation.Total);

        // 4. /builder/quote agrees: 5450
        using var quoteRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/quote", new { name = "Offer Rig", parts = selected });
        Assert.Equal(HttpStatusCode.OK, quoteRes.StatusCode);
        var quoteDoc = (await quoteRes.Content.ReadFromJsonAsync<QuoteDocument>())!;
        Assert.Equal(5450m, quoteDoc.Quote.Total);

        // 5. Transfer to cart (/store/cart/evaluate) agrees: 5450 with zero changes
        var cartLines = eval.Parts.Select(p => new
        {
            code = p.Item.Code,
            quantity = p.Quantity,
            priceOption = eval.PriceOption,
            expectedUnitPrice = p.UnitPrice,
            expectedPriceOption = eval.PriceOption
        }).ToArray();
        using var cartRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            fulfillmentMethod = OrderFulfillment.Pickup,
            lines = cartLines
        });
        var cart = (await cartRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(5450m, cart.Subtotal);
        Assert.False(cart.HasChanges);

        // 6. Drift between selection and purchase: offer expires -> saved build shows 6000, cart flags RequiresCustomerConfirmation, stale checkout returns 409 PRICE_CHANGED!
        env.Clock.Advance(TimeSpan.FromHours(1));
        var reloadedSaved = await env.Anonymous.GetFromJsonAsync<SavedBuildView>($"{Root}/saved/{saved.Token}");
        Assert.Equal(6000m, reloadedSaved!.Evaluation.Total);

        using var driftedCartRes = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/store/cart/evaluate", new
        {
            fulfillmentMethod = OrderFulfillment.Pickup,
            lines = cartLines
        });
        var driftedCart = (await driftedCartRes.Content.ReadFromJsonAsync<CartEvaluationView>())!;
        Assert.Equal(6000m, driftedCart.Subtotal);
        Assert.True(driftedCart.RequiresCustomerConfirmation);

        using var staleOrder = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Drift Buyer", phone = "01022223333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            expectedSubtotal = 5450m,
            items = eval.Parts.Select(p => new { code = p.Item.Code, quantity = p.Quantity, priceOption = eval.PriceOption }).ToArray()
        });
        Assert.Equal(HttpStatusCode.Conflict, staleOrder.StatusCode);

        // Confirming with fresh 6000 succeeds!
        using var freshOrder = await TestSignIn.PostJsonAsync(env.Anonymous, "/api/v1/orders", new
        {
            customer = new { name = "Drift Buyer", phone = "01022223333", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            expectedSubtotal = 6000m,
            items = eval.Parts.Select(p => new { code = p.Item.Code, quantity = p.Quantity, priceOption = eval.PriceOption }).ToArray()
        });
        Assert.Equal(HttpStatusCode.OK, freshOrder.StatusCode);
        Assert.Equal(6000m, (await freshOrder.Content.ReadFromJsonAsync<CustomerOrderView>())!.Subtotal);
    }

    [Fact]
    public async Task P05_BUG_15_and_17_distinguish_warning_vs_conflict_handle_missing_or_blank_specs_and_block_in_build_only_without_bundle()
    {
        await using var env = await Env.StartAsync(fixture);

        // 1. P05-BUG-15: InBuild-only CPU cannot be ordered alone in /check or /quote; adding BOARD makes it orderable!
        var buildOnlyCpu = await env.ItemAsync("CPU", "Bundle-Only CPU", 3000m, 500m, specs: new() { ["socket"] = "AM5", ["power_w"] = "100" });
        var loaded = await env.Retail.StockItems.GetAsync(buildOnlyCpu.Id, false, false);
        await env.Retail.StockItems.UpdateAsync(buildOnlyCpu.Id, new StockItemUpdate(
            loaded.ModelName, loaded.CategoryId, loaded.BrandId, loaded.ProductId, loaded.Price, loaded.WithBoardExtra, loaded.AloneExtra,
            loaded.WarrantyLabel, loaded.WarrantyMonths, loaded.HasBox, loaded.IsHidden, loaded.InternalNote, loaded.Specs, loaded.RowVersion,
            PriceOptions: new ItemPriceOptions(Alone: false, WithBoard: false, InBuild: true)));

        var am5Board = await env.ItemAsync("BOARD", "AM5 Board", 2000m, 300m, specs: new() { ["socket"] = "AM5", ["power_w"] = "50" });
        var am4Board = await env.ItemAsync("BOARD", "AM4 Board", 1800m, 300m, specs: new() { ["socket"] = "AM4", ["power_w"] = "50" });

        using var aloneCheckRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/check", new
        {
            parts = new object[] { new { code = buildOnlyCpu.Code, quantity = 1 } }
        });
        var aloneCheck = (await aloneCheckRes.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.False(aloneCheck.CanOrder);
        var reqIssue = Assert.Single(aloneCheck.Issues, i => i.Code == BuilderIssueCode.RequiresBuild);
        Assert.Equal((BuilderIssueLevel.Conflict, BuilderSlot.Cpu), (reqIssue.Level, reqIssue.Slot));

        using var aloneQuoteRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/quote", new
        {
            parts = new object[] { new { code = buildOnlyCpu.Code, quantity = 1 } }
        });
        Assert.Equal(HttpStatusCode.Conflict, aloneQuoteRes.StatusCode);

        using var pairedCheckRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/check", new
        {
            parts = new object[] { new { code = buildOnlyCpu.Code, quantity = 1 }, new { code = am5Board.Code, quantity = 1 } }
        });
        var pairedCheck = (await pairedCheckRes.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.True(pairedCheck.CanOrder);
        Assert.Empty(pairedCheck.Issues);

        // 2. Warning (>80% PSU -> CanOrder = true) vs Conflict (>100% PSU, socket mismatch, GPU clearance -> CanOrder = false)
        var psu500 = await env.ItemAsync("PSU", "500W PSU", 800m, 100m, specs: new() { ["power_w"] = "500" });
        var gpu270 = await env.ItemAsync("GPU", "270W GPU", 5000m, 500m, specs: new() { ["power_w"] = "270", ["gpu_length_mm"] = "340" });
        var smallCase = await env.ItemAsync("CASE", "Compact Case", 900m, 100m, specs: new() { ["max_gpu_length_mm"] = "320" });

        // 100 + 50 + 270 = 420W / 500W = 84% -> Warning ONLY, CanOrder = true!
        using var warnRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/check", new
        {
            parts = new object[]
            {
                new { code = buildOnlyCpu.Code, quantity = 1 },
                new { code = am5Board.Code, quantity = 1 },
                new { code = gpu270.Code, quantity = 1 },
                new { code = psu500.Code, quantity = 1 }
            }
        });
        var warnEval = (await warnRes.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.True(warnEval.CanOrder);
        Assert.Equal((BuilderIssueLevel.Warning, BuilderIssueCode.PowerNearCapacity), (Assert.Single(warnEval.Issues).Level, warnEval.Issues[0].Code));

        // Adding compact case (max 320mm < 340mm) -> OverLimit Conflict, CanOrder = false!
        using var clearanceRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/check", new
        {
            parts = new object[]
            {
                new { code = buildOnlyCpu.Code, quantity = 1 },
                new { code = am5Board.Code, quantity = 1 },
                new { code = gpu270.Code, quantity = 1 },
                new { code = smallCase.Code, quantity = 1 },
                new { code = psu500.Code, quantity = 1 }
            }
        });
        var clearanceEval = (await clearanceRes.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.False(clearanceEval.CanOrder);
        Assert.Contains(clearanceEval.Issues, i => i.Level == BuilderIssueLevel.Conflict && i.Code == BuilderIssueCode.OverLimit);

        // Socket mismatch (AM5 CPU + AM4 Board) -> Conflict, CanOrder = false!
        using var mismatchRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/check", new
        {
            parts = new object[] { new { code = buildOnlyCpu.Code, quantity = 1 }, new { code = am4Board.Code, quantity = 1 } }
        });
        var mismatchEval = (await mismatchRes.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.False(mismatchEval.CanOrder);
        Assert.Contains(mismatchEval.Issues, i => i.Level == BuilderIssueLevel.Conflict && i.Code == BuilderIssueCode.SpecMismatch);

        // 3. P05-BUG-17: Missing specs, punctuation-only compatibility spec (", /"), and 0W PSU never create false conflicts!
        var blankSpecBoard = await env.ItemAsync("BOARD", "Blank Spec Board", 1500m, 200m, specs: new() { ["socket"] = " , / | " });
        var zeroPsu = await env.ItemAsync("PSU", "Unrated PSU", 600m, 100m, specs: new() { ["power_w"] = "0" });
        var noSpecRam = await env.ItemAsync("RAM", "Plain RAM", 700m, 100m, specs: null);
        using var missingRes = await TestSignIn.PostJsonAsync(env.Anonymous, $"{Root}/check", new
        {
            parts = new object[]
            {
                new { code = buildOnlyCpu.Code, quantity = 1 },
                new { code = blankSpecBoard.Code, quantity = 1 },
                new { code = noSpecRam.Code, quantity = 1 },
                new { code = zeroPsu.Code, quantity = 1 }
            }
        });
        var missingEval = (await missingRes.Content.ReadFromJsonAsync<BuilderEvaluation>())!;
        Assert.True(missingEval.CanOrder);
        Assert.Empty(missingEval.Issues);
        Assert.Null(missingEval.PsuCapacityWatts);
    }

    [Fact]
    public async Task P05_BUG_18_from_build_caps_duplicate_models_to_available_free_stock_and_lists_excess_as_unmatched()
    {
        await using var env = await Env.StartAsync(fixture);
        // Free stock: only 1 unit of DDR5 16GB!
        var freeRam = await env.ItemAsync("RAM", "DDR5 16GB Stick", 1000m, 150m, quantity: 1);
        var freeCpu = await env.ItemAsync("CPU", "Core i5 Free", 3000m, 400m, quantity: 2);
        var freeBoard = await env.ItemAsync("BOARD", "B760 Free", 2000m, 300m, quantity: 2);

        // Ready build contains 1 CPU + 1 BOARD + 2 sticks of the SAME RAM model!
        var buildUnits = await env.Retail.ReceiveUnitsAsync(Receipt(Guid.NewGuid(), null,
        [
            new ReceiptLine("Core i5 Free", "New", 1, 1800m, 3000m, env.Categories["CPU"]),
            new ReceiptLine("B760 Free", "New", 1, 1200m, 2000m, env.Categories["BOARD"]),
            new ReceiptLine("DDR5 16GB Stick", "New", 2, 600m, 1000m, env.Categories["RAM"])
        ]), env.BootstrapActorId);
        var build = await env.Retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Dual RAM PC", [.. buildUnits.Select(u => u.Id)]));
        build = await env.Retail.Assemblies.UpdateAssemblyAsync(build.Id,
            new AssemblyUpdateRequest("Dual RAM PC", "تجميعة رامتين", "Dual RAM PC", 7000m, build.RowVersion));
        build = await env.Retail.Assemblies.SetAssemblyPublishedAsync(build.Id, true, build.RowVersion);

        var fromBuild = await env.Anonymous.GetFromJsonAsync<BuilderFromBuildView>($"{Root}/from-build/{build.Code}");
        Assert.NotNull(fromBuild);
        var ramPart = Assert.Single(fromBuild!.Evaluation.Parts, p => p.Item.Code == freeRam.Code);
        Assert.Equal((1, true), (ramPart.Quantity, ramPart.IsAvailable));
        Assert.True(fromBuild.Evaluation.CanOrder);
        var overflow = Assert.Single(fromBuild.Unmatched);
        Assert.Equal("DDR5 16GB Stick", overflow.ModelName);
        _ = (freeCpu, freeBoard);
    }

    [Fact]
    public async Task P05_BUG_19_stale_category_invalid_enums_private_isolation_and_custom_moderation_permissions()
    {
        await using var env = await Env.StartAsync(fixture);
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-owner@example.test", verified: true, active: true, roleCode: "Customer");
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-other@example.test", verified: true, active: true, roleCode: "Customer");
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-mod@example.test", verified: true, active: true,
            roleCode: "p05-mod-role", "Catalog.ManageProducts");
        await EmailCodeSignInTests.CreateAccountAsync(env.Database, "p05-nomod@example.test", verified: true, active: true,
            roleCode: "p05-nomod-role", "Sales.ViewOrders");

        var owner = env.NewClient();
        await TestSignIn.SignInAsync(owner, env.Factory.Services, "p05-owner@example.test");
        var other = env.NewClient();
        await TestSignIn.SignInAsync(other, env.Factory.Services, "p05-other@example.test");
        var moderator = env.NewClient();
        await TestSignIn.SignInAsync(moderator, env.Factory.Services, "p05-mod@example.test");
        var nonModerator = env.NewClient();
        await TestSignIn.SignInAsync(nonModerator, env.Factory.Services, "p05-nomod@example.test");

        var cpu = await env.ItemAsync("CPU", "Stale Test CPU", 2500m, 400m);
        var ssd = await env.ItemAsync("SSD", "Stale Test SSD", 900m, 150m);

        // 1. Private build isolation: anonymous & stranger get 404 on read, copy, reactions
        using var privRes = await TestSignIn.PostJsonAsync(owner, $"{Root}/saved", new
        {
            name = "My Private Rig",
            visibility = "Private",
            parts = new object[] { new { code = cpu.Code, quantity = 1 } }
        });
        Assert.Equal(HttpStatusCode.OK, privRes.StatusCode);
        var priv = (await privRes.Content.ReadFromJsonAsync<SavedBuildView>())!;
        Assert.True(priv.IsOwner);
        Assert.Equal(HttpStatusCode.NotFound, (await env.Anonymous.GetAsync($"{Root}/saved/{priv.Token}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"{Root}/saved/{priv.Token}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await TestSignIn.PostJsonAsync(other, $"{Root}/saved/{priv.Token}/copy", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await TestSignIn.SendJsonAsync(other, HttpMethod.Put, $"{Root}/saved/{priv.Token}/reactions/Heart", new { })).StatusCode);

        // 2. Public build -> custom permission moderation (Catalog.ManageProducts = 200, Sales.ViewOrders = 403) + Cache-Control: no-store
        using var pubSaveRes = await TestSignIn.PostJsonAsync(owner, $"{Root}/saved", new
        {
            name = "Gallery Rig",
            visibility = "Public",
            parts = new object[] { new { code = cpu.Code, quantity = 1 }, new { code = ssd.Code, quantity = 1 } }
        });
        var pub = (await pubSaveRes.Content.ReadFromJsonAsync<SavedBuildView>())!;
        Assert.Equal(BuildModerationStatus.Pending, pub.Moderation);

        Assert.Equal(HttpStatusCode.Forbidden, (await nonModerator.GetAsync("/api/v1/admin/customer-builds")).StatusCode);
        using var modListRes = await moderator.GetAsync("/api/v1/admin/customer-builds?status=Pending");
        Assert.Equal(HttpStatusCode.OK, modListRes.StatusCode);
        Assert.Contains("no-store", modListRes.Headers.CacheControl?.ToString() ?? string.Empty);

        using var approveRes = await TestSignIn.PostJsonAsync(moderator, $"/api/v1/admin/customer-builds/{pub.Token}/decision",
            new { decision = "Approved" });
        Assert.Equal(HttpStatusCode.OK, approveRes.StatusCode);

        // Non-owner reading public build must NOT see Moderation status
        var strangerRead = await other.GetFromJsonAsync<SavedBuildView>($"{Root}/saved/{pub.Token}");
        Assert.False(strangerRead!.IsOwner);
        Assert.Null(strangerRead.Moderation);

        // 3. P05-BUG-19a: Invalid numeric enum values return 400 (never 500)
        using var badVis = await TestSignIn.SendJsonAsync(owner, HttpMethod.Put, $"{Root}/saved/{priv.Token}/visibility", new { visibility = 99 });
        Assert.Equal(HttpStatusCode.BadRequest, badVis.StatusCode);
        using var badDec = await TestSignIn.PostJsonAsync(moderator, $"/api/v1/admin/customer-builds/{pub.Token}/decision", new { decision = 99 });
        Assert.Equal(HttpStatusCode.BadRequest, badDec.StatusCode);
        using var badModQ = await moderator.GetAsync("/api/v1/admin/customer-builds?status=99");
        Assert.Equal(HttpStatusCode.BadRequest, badModQ.StatusCode);
        using var badReact = await TestSignIn.SendJsonAsync(other, HttpMethod.Put, $"{Root}/saved/{pub.Token}/reactions/99", new { });
        Assert.Equal(HttpStatusCode.BadRequest, badReact.StatusCode);

        // 4. P05-BUG-19b: Admin removes SSD category from PC Builder (ShowInBuilder = false) -> saved link, community gallery & moderation queue STILL load 200 (never crash with 400!)
        using (var scope = env.Factory.Services.CreateScope())
        {
            var taxonomy = scope.ServiceProvider.GetRequiredService<TaxonomyService>();
            var ssdCat = (await taxonomy.GetCategoriesAsync()).Single(c => c.Id == env.Categories["SSD"]);
            await taxonomy.SaveCategoryAsync(ssdCat.Id, new CategoryInput(
                ssdCat.Name, ssdCat.Slug, ssdCat.ParentId, ssdCat.Description, ssdCat.IconStorageKey,
                ssdCat.SortOrder, ssdCat.IsActive, ssdCat.RowVersion, ssdCat.Code, ssdCat.ShowInMenu, ShowInBuilder: false));
        }

        using var staleSavedRes = await env.Anonymous.GetAsync($"{Root}/saved/{pub.Token}");
        Assert.Equal(HttpStatusCode.OK, staleSavedRes.StatusCode);
        var staleSaved = (await staleSavedRes.Content.ReadFromJsonAsync<SavedBuildView>())!;
        Assert.Contains(ssd.Code, staleSaved.Evaluation.MissingCodes);
        Assert.False(staleSaved.Evaluation.CanOrder);

        using var staleGalleryRes = await env.Anonymous.GetAsync($"{Root}/community");
        Assert.Equal(HttpStatusCode.OK, staleGalleryRes.StatusCode);
        var staleGallery = (await staleGalleryRes.Content.ReadFromJsonAsync<PagedResult<CommunityBuildCard>>())!;
        Assert.Single(staleGallery.Items, c => c.Token == pub.Token && !c.CanOrder);

        using var staleModRes = await moderator.GetAsync("/api/v1/admin/customer-builds?status=Approved");
        Assert.Equal(HttpStatusCode.OK, staleModRes.StatusCode);
    }
}
