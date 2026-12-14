using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using HardwareStore.Common.Domain;
using HardwareStore.Common.Infrastructure.Export;
using HardwareStore.Modules.Catalog;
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
/// Fast unit-level security regression tests (no Docker required):
/// CSV formula neutralization, image polyglot/XSS rejection, XLSX XXE/Zip-Bomb guards, and strict numeric bounds.
/// </summary>
public sealed class SecurityHardeningUnitTests
{
    [Theory]
    [InlineData("=CMD|' /C calc'!A0")]
    [InlineData("+1+1")]
    [InlineData("-2+3")]
    [InlineData("@SUM(1+1)")]
    [InlineData("\t=1+1")]
    [InlineData("\n=1+1")]
    [InlineData("\r=1+1")]
    [InlineData("   =CMD|' /C calc'!A0")]
    [InlineData("  +SUM(A1:A2)")]
    [InlineData("  @HYPERLINK(\"https://evil.example\")")]
    public void Csv_export_neutralizes_formula_injection_including_whitespace_prefixed_payloads(string payload)
    {
        var table = new ExportTable(["Customer"], [[ExportCell.Text(payload)]]);
        var bytes = CsvExportWriter.Write(table);
        var csv = Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3);
        var lines = csv.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal(2, lines.Length);

        var cell = lines[1];
        // Either directly starts with apostrophe or is RFC-4180 quoted starting with "'
        Assert.True(cell.StartsWith("'", StringComparison.Ordinal) || cell.StartsWith("\"'", StringComparison.Ordinal),
            $"Expected neutralized formula cell for '{payload}', got: {cell}");
    }

    [Fact]
    public async Task Image_processor_rejects_svg_xss_html_polyglot_empty_and_oversized_uploads()
    {
        var processor = new SkiaCatalogImageProcessor(new CatalogMediaOptions
        {
            RootPath = Path.GetTempPath(),
            MaxUploadBytes = 1024
        });

        var svg = Encoding.UTF8.GetBytes("<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"alert(1)\"><script>alert(1)</script></svg>");
        var html = Encoding.UTF8.GetBytes("<!doctype html><html><body><script>alert(1)</script></body></html>");
        var oversized = new byte[2048];

        await Assert.ThrowsAsync<CatalogValidationException>(() =>
            processor.ProcessAsync(new CatalogImageUpload(new MemoryStream(svg), svg.Length, "xss.svg", "image/svg+xml")));
        await Assert.ThrowsAsync<CatalogValidationException>(() =>
            processor.ProcessAsync(new CatalogImageUpload(new MemoryStream(html), html.Length, "fake.png", "image/png")));
        await Assert.ThrowsAsync<CatalogValidationException>(() =>
            processor.ProcessAsync(new CatalogImageUpload(new MemoryStream([]), 0, "empty.png", "image/png")));
        await Assert.ThrowsAsync<CatalogValidationException>(() =>
            processor.ProcessAsync(new CatalogImageUpload(new MemoryStream(oversized), oversized.Length, "big.png", "image/png")));
    }

    [Fact]
    public void Xlsx_reader_blocks_xxe_doctype_and_zip_bomb_entry_limits()
    {
        using var xxeStream = new MemoryStream();
        using (var zip = new ZipArchive(xxeStream, ZipArchiveMode.Create, leaveOpen: true))
        {
            using var writer = new StreamWriter(zip.CreateEntry("xl/worksheets/sheet1.xml").Open(), new UTF8Encoding(false));
            writer.Write("<?xml version=\"1.0\"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]><worksheet><sheetData><row r=\"1\"><c r=\"A1\"><v>&xxe;</v></c></row></sheetData></worksheet>");
        }
        Assert.Throws<XlsxReadException>(() => XlsxImportReader.ReadFirstSheet(xxeStream.ToArray()));

        using var bombStream = new MemoryStream();
        using (var zip = new ZipArchive(bombStream, ZipArchiveMode.Create, leaveOpen: true))
        {
            for (var i = 0; i <= XlsxImportReader.MaxEntries; i++)
            {
                using var writer = new StreamWriter(zip.CreateEntry($"part-{i}.xml").Open(), new UTF8Encoding(false));
                writer.Write("<x/>");
            }
        }
        Assert.Throws<XlsxReadException>(() => XlsxImportReader.ReadFirstSheet(bombStream.ToArray()));
    }

    [Fact]
    public void Order_rules_reject_invalid_payments_reservation_hours_and_phones()
    {
        Assert.Throws<RetailException>(() => OrderRules.ValidatePayment(0m));
        Assert.Throws<RetailException>(() => OrderRules.ValidatePayment(-50m));
        Assert.Throws<RetailException>(() => OrderRules.ValidatePayment(10.123m));
        Assert.Throws<RetailException>(() => OrderRules.ValidateReservationHours(0));
        Assert.Throws<RetailException>(() => OrderRules.ValidateReservationHours(-1));
        Assert.Throws<RetailException>(() => OrderRules.ValidateReservationHours(OrderRules.MaxReservationHours + 1));
        Assert.Throws<RetailException>(() => OrderRules.Phone("123"));
        Assert.Throws<RetailException>(() => OrderRules.PaymentMethod(OrderPaymentMethod.Cash, OrderChannel.Online));
    }
}

/// <summary>
/// Full-stack PostgreSQL AppSec, IDOR, Offer pricing, CSRF/Headers, and Concurrency stress tests.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class SecurityHardeningPostgreSqlTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly Guid Actor = Guid.NewGuid();

    private static IdentityLoginApiFactory CreateFactory(string connectionString, TimeProvider? clock = null) =>
        new(connectionString, timeProvider: clock, configureTestServices: services =>
        {
            services.RemoveAll<IDbContextFactory<RetailDbContext>>();
            services.AddDbContextFactory<RetailDbContext>(options => options.UseNpgsql(connectionString));
            services.RemoveAll<IDbContextFactory<StorefrontDbContext>>();
            services.AddDbContextFactory<StorefrontDbContext>(options => options.UseNpgsql(connectionString));
            services.RemoveAll<IDbContextFactory<CatalogDbContext>>();
            services.AddDbContextFactory<CatalogDbContext>(options => options.UseNpgsql(connectionString));
        });

    private static async Task<string> GetCsrfAsync(HttpClient client)
    {
        var response = await client.GetAsync("/api/v1/identity/antiforgery");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<CsrfPayload>())!.RequestToken;
    }

    private static async Task<HttpResponseMessage> PostCsrfAsync(HttpClient client, string url, object body)
    {
        var csrf = await GetCsrfAsync(client);
        using var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = JsonContent.Create(body) };
        request.Headers.Add("X-CSRF-TOKEN", csrf);
        return await client.SendAsync(request);
    }

    private static async Task<OrderView> DeliverAsync(RetailTestServices retail, OrderView order) =>
        await retail.StatusesAsync(order, order.FulfillmentMethod == OrderFulfillment.Delivery
            ? [OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Shipped, OrderStatus.Delivered]
            : [OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered]);

    [Fact]
    public async Task Security_headers_are_set_server_header_is_suppressed_and_csrf_is_enforced()
    {
        var database = await fixture.CreateDatabaseAsync();
        await using var factory = CreateFactory(database.ConnectionString);
        using var client = factory.CreatePreflightedClient(new() { HandleCookies = true });

        var health = await client.GetAsync("/health/live");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        Assert.Equal("nosniff", health.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", health.Headers.GetValues("X-Frame-Options").Single());
        Assert.False(health.Headers.Contains("Server"));

        // Mutating route without X-CSRF-TOKEN must be rejected before reaching handler logic.
        var customerId = await EmailCodeSignInTests.CreateAccountAsync(database, "csrf-buyer@example.test", verified: true, active: true,
            roleCode: "customer", []);
        await TestSignIn.SignInAsync(client, factory.Services, "csrf-buyer@example.test");
        Assert.NotEqual(Guid.Empty, customerId);

        using var noCsrf = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/orders/mine/{Guid.NewGuid()}/cancel")
        {
            Content = JsonContent.Create(new { reason = "test" })
        };
        var rejected = await client.SendAsync(noCsrf);
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
    }

    [Fact]
    public async Task Customer_idor_and_cancellation_rules_are_enforced_end_to_end()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(DateTimeOffset.UtcNow);
        var retail = database.CreateRetailServices(clock);
        var item = await retail.PublishedItemAsync("IDOR GPU", 2, 12000m);

        var aliceId = await EmailCodeSignInTests.CreateAccountAsync(database, "alice-sec@example.test", verified: true, active: true, "customer", []);
        var bobId = await EmailCodeSignInTests.CreateAccountAsync(database, "bob-sec@example.test", verified: true, active: true, "customer", []);

        var aliceOrder = await retail.Orders.CreateOnlineAsync(
            Checkout([StockLine(item.Id)], OrderFulfillment.Pickup, email: "alice-sec@example.test"),
            Policy(userId: aliceId));

        await using var factory = CreateFactory(database.ConnectionString, clock);
        using var bob = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(bob, factory.Services, "bob-sec@example.test");

        // Bob cannot access admin ERP routes or Alice's order (IDOR).
        Assert.Equal(HttpStatusCode.Forbidden, (await bob.GetAsync("/api/v1/admin/retail/orders")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await bob.GetAsync("/api/v1/admin/retail/returns")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await bob.GetAsync("/api/v1/admin/retail/money/accounts")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await bob.GetAsync("/api/v1/admin/dashboard")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bob.GetAsync($"/api/v1/orders/mine/{aliceOrder.Order.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await PostCsrfAsync(bob, $"/api/v1/orders/mine/{aliceOrder.Order.Id}/cancel", new { reason = "steal" })).StatusCode);

        // Alice can cancel her own New order and receives a Cancelled email.
        using var alice = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(alice, factory.Services, "alice-sec@example.test");
        var cancelResp = await PostCsrfAsync(alice, $"/api/v1/orders/mine/{aliceOrder.Order.Id}/cancel", new { reason = "Changed my mind" });
        Assert.Equal(HttpStatusCode.OK, cancelResp.StatusCode);
        var cancelled = await cancelResp.Content.ReadFromJsonAsync<CustomerOrderView>();
        Assert.Equal(OrderStatus.Cancelled, cancelled!.Status);

        // Once cancelled (or confirmed), cancelling again returns 409 Conflict.
        var cancelAgain = await PostCsrfAsync(alice, $"/api/v1/orders/mine/{aliceOrder.Order.Id}/cancel", new { reason = "Second try" });
        Assert.Equal(HttpStatusCode.Conflict, cancelAgain.StatusCode);

        var aliceConfirmed = await retail.Orders.CreateOnlineAsync(
            Checkout([StockLine(item.Id)], OrderFulfillment.Pickup, email: "alice-sec@example.test"),
            Policy(userId: aliceId));
        await retail.StatusAsync(aliceConfirmed.Order, OrderStatus.Confirmed);
        var cancelConfirmed = await PostCsrfAsync(alice, $"/api/v1/orders/mine/{aliceConfirmed.Order.Id}/cancel", new { reason = "Too late" });
        Assert.Equal(HttpStatusCode.Conflict, cancelConfirmed.StatusCode);
        Assert.NotEqual(Guid.Empty, bobId);
    }

    [Fact]
    public async Task Online_checkout_applies_server_offer_price_and_ignores_extra_client_price_fields()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(DateTimeOffset.UtcNow);
        var retail = database.CreateRetailServices(clock);
        var item = await retail.PublishedItemAsync("Offer Security GPU", 3, 10000m);

        await using var factory = CreateFactory(database.ConnectionString, clock);
        using (var scope = factory.Services.CreateScope())
        {
            await using var storefrontDb = database.CreateStorefrontContext();
            storefrontDb.ContentPolicies.Add(new ContentPolicy
            {
                Id = Guid.CreateVersion7(),
                Kind = "Terms",
                TitleAr = "الشروط",
                TitleEn = "Terms",
                BodyAr = "الشروط",
                BodyEn = "Terms",
                Status = "Published",
                VersionNumber = 1,
                PublishedAtUtc = clock.GetUtcNow(),
                CreatedAtUtc = clock.GetUtcNow(),
                UpdatedAtUtc = clock.GetUtcNow()
            });
            await storefrontDb.SaveChangesAsync();

            var offers = scope.ServiceProvider.GetRequiredService<OfferService>();
            var created = await offers.CreateAsync(new OfferInput(
                "عرض فلاش", "Flash Deal", null, null,
                clock.GetUtcNow().AddHours(-1), clock.GetUtcNow().AddHours(6), 1,
                [new OfferItemInput(item.Id, 8500m, OfferItemKind.StockItem, OfferDiscountType.FixedAmount, 1500m)]));
            await offers.SetPublishedAsync(created.Id, true, created.RowVersion);
        }

        await EmailCodeSignInTests.CreateAccountAsync(database, "tamper@example.test", verified: true, active: true, "customer", []);
        using var client = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(client, factory.Services, "tamper@example.test");
        // Attempt to tamper with price/status in the JSON body; server must ignore them and compute 10000 - 1500 = 8500.
        var checkoutResp = await PostCsrfAsync(client, "/api/v1/orders", new
        {
            customer = new { name = "Tamper Test", phone = "01012345678", email = "tamper@example.test" },
            fulfillmentMethod = OrderFulfillment.Pickup,
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            termsAccepted = true,
            status = "Completed",
            total = 1,
            items = new[] { new { code = item.Code, quantity = 1, priceOption = "Alone", unitPrice = 1, salePrice = 1 } }
        });

        Assert.Equal(HttpStatusCode.OK, checkoutResp.StatusCode);
        var placed = await checkoutResp.Content.ReadFromJsonAsync<CustomerOrderView>();
        Assert.NotNull(placed);
        Assert.Equal(OrderStatus.New, placed!.Status);
        Assert.Equal(8500m, placed.Subtotal);
        Assert.Equal(8500m, placed.Total);
    }

    [Fact]
    public async Task Concurrency_ten_confirmations_on_single_stock_unit_allow_only_one_winner()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(DateTimeOffset.UtcNow);
        var retail = database.CreateRetailServices(clock);
        var item = await retail.PublishedItemAsync("Single Unit RTX", 1, 25000m);

        var orders = new List<OrderView>();
        for (var i = 0; i < 10; i++)
        {
            var order = await retail.CheckoutAsync(Checkout([StockLine(item.Id)], OrderFulfillment.Pickup, phone: $"010000010{i:00}"));
            orders.Add(order);
        }

        var results = await Task.WhenAll(orders.Select(async order =>
        {
            try
            {
                await retail.StatusAsync(order, OrderStatus.Confirmed);
                return 200;
            }
            catch (RetailException ex)
            {
                return ex.StatusCode;
            }
        }));

        Assert.Equal(1, results.Count(code => code == 200));
        Assert.Equal(9, results.Count(code => code == 409));
    }

    [Fact]
    public async Task Concurrency_ten_checkouts_on_single_use_coupon_allow_only_one_redemption()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(DateTimeOffset.UtcNow);
        var retail = database.CreateRetailServices(clock);
        var item = await retail.PublishedItemAsync("Coupon Race GPU", 20, 2000m);
        await retail.Coupons.CreateAsync(new CouponInput("ONEONLY", "Flash", CouponDiscountKind.Amount, 200m, null, null, MaxUses: 1, OncePerCustomer: false));

        var results = await Task.WhenAll(Enumerable.Range(0, 10).Select(async i =>
        {
            try
            {
                await retail.CheckoutAsync(Checkout([StockLine(item.Id)], OrderFulfillment.Pickup, phone: $"010000020{i:00}") with { CouponCode = "ONEONLY" });
                return 200;
            }
            catch (RetailException ex)
            {
                return ex.StatusCode;
            }
        }));

        Assert.Equal(1, results.Count(code => code == 200));
        Assert.Equal(9, results.Count(code => code == 400));
    }

    [Fact]
    public async Task Concurrency_five_parallel_payments_for_full_balance_succeed_only_once()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(DateTimeOffset.UtcNow);
        var retail = database.CreateRetailServices(clock);
        var item = await retail.PublishedItemAsync("Payment Race GPU", 2, 1000m);
        var order = await retail.CheckoutAsync(Checkout([StockLine(item.Id)], OrderFulfillment.Pickup));
        var confirmed = await retail.StatusAsync(order, OrderStatus.Confirmed);

        var results = await Task.WhenAll(Enumerable.Range(0, 5).Select(async _ =>
        {
            try
            {
                await retail.Payments.AddPaymentAsync(confirmed.Id,
                    new OrderPaymentRequest(OrderPaymentMethod.Cash, confirmed.Total, null, confirmed.RowVersion), Actor);
                return 200;
            }
            catch (RetailException ex)
            {
                return ex.StatusCode;
            }
        }));

        Assert.Equal(1, results.Count(code => code == 200));
        Assert.Equal(4, results.Count(code => code == 409));

        var reloaded = (await retail.Orders.GetAdminOrderDetailAsync(confirmed.Id, false)).Order;
        Assert.Equal(confirmed.Total, reloaded.PaidAmount);
        Assert.Single(reloaded.Payments);
    }

    [Fact]
    public async Task Concurrency_five_parallel_return_inspections_refund_only_once()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(DateTimeOffset.UtcNow);
        var retail = database.CreateRetailServices(clock);
        var item = await retail.PublishedItemAsync("Return Race GPU", 1, 1500m);
        var order = await retail.CheckoutAsync(Checkout([StockLine(item.Id)], OrderFulfillment.Pickup));
        var delivered = await DeliverAsync(retail, order);
        await retail.Payments.AddPaymentAsync(delivered.Id,
            new OrderPaymentRequest(OrderPaymentMethod.Cash, delivered.Total, null, delivered.RowVersion), Actor);
        var detail = await retail.Orders.GetAdminOrderDetailAsync(delivered.Id, false);
        var orderLine = Assert.Single(detail.Order.Items);
        var unitId = Assert.Single(detail.Units).UnitId;

        var opened = await retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(delivered.Id, orderLine.Id, unitId, 1500m, "Defective fan", ReturnCategory.Damaged), Actor);

        var results = await Task.WhenAll(Enumerable.Range(0, 5).Select(async _ =>
        {
            try
            {
                await retail.Returns.InspectReturnAsync(opened.Id, new ReturnInspectRequest("Used", "Checked", opened.RowVersion), Actor);
                return 200;
            }
            catch (RetailException ex)
            {
                return ex.StatusCode;
            }
        }));

        Assert.Equal(1, results.Count(code => code == 200));
        Assert.Equal(4, results.Count(code => code == 409));

        var after = (await retail.Orders.GetAdminOrderDetailAsync(delivered.Id, false)).Order;
        Assert.Equal(1500m, after.RefundedAmount);
    }

    private sealed record CsrfPayload(string RequestToken);
}
