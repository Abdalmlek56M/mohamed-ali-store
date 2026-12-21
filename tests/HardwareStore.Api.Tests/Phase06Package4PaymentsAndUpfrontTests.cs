using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;
using SkiaSharp;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 06 Package 4: Upfront (shipping + deposit), deposit/payment waiver with Step-Up,
/// payment collection idempotency (P06-BUG-15), payment-method vs money-account kind match (P06-BUG-16),
/// treasury/dashboard/business-report boundaries, closed/refunded guards (P06-BUG-17..19), and non-duplicate accrual/refund.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase06Package4PaymentsAndUpfrontTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private sealed class Env(OwnerBootstrapDatabase database, IdentityLoginApiFactory factory, MutableTimeProvider clock) : IAsyncDisposable
    {
        private readonly List<HttpClient> _clients = [];
        public OwnerBootstrapDatabase Database { get; } = database;
        public IdentityLoginApiFactory Factory { get; } = factory;
        public MutableTimeProvider Clock { get; } = clock;
        public RetailTestServices Retail { get; } = database.CreateRetailServices(clock);
        public Guid Admin1Id { get; private set; }
        public HttpClient Owner { get; private set; } = null!;
        public HttpClient Admin1 { get; private set; } = null!;
        public HttpClient Admin2 { get; private set; } = null!;
        public Guid CashAccountId { get; private set; }
        public Guid InstaPayAccountId { get; private set; }

        public static async Task<Env> StartAsync(OwnerBootstrapPostgreSqlFixture fixture)
        {
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 16, 0, 0, TimeSpan.Zero));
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
            await EmailCodeSignInTests.CreateAccountAsync(Database, "p06-p4-owner@example.test", verified: true, active: true,
                roleCode: "Owner", HardwareStore.Modules.Identity.Authorization.PermissionCatalog.All.ToArray());
            Admin1Id = await AdminApiFactory.StaffAsync(Database, "p06-p4-admin1@example.test",
                "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.CompleteOrder",
                "Sales.ProcessReturn", "Sales.ViewCustomerContact", "Finance.VerifyPayment", "Finance.ViewVaults",
                "Finance.ViewReports", "Finance.Disburse", "Finance.ManagePartnerAgreements",
                "Inventory.View", "Inventory.ViewCosts");
            await AdminApiFactory.StaffAsync(Database, "p06-p4-admin2@example.test",
                "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.CompleteOrder", "Finance.VerifyPayment");
            Owner = await AdminApiFactory.SignedInAsync(Factory, "p06-p4-owner@example.test");
            Admin1 = await AdminApiFactory.SignedInAsync(Factory, "p06-p4-admin1@example.test");
            Admin2 = await AdminApiFactory.SignedInAsync(Factory, "p06-p4-admin2@example.test");
            _clients.Add(Owner);
            _clients.Add(Admin1);
            _clients.Add(Admin2);

            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط", "Terms", "نص", "Body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, Admin1Id);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Shipping with
            {
                DefaultFee = 75m,
                FreeShippingEnabled = false
            }, current.RowVersion, Admin1Id);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Payment with
            {
                ShippingPaidUpfront = true,
                DepositRequired = true,
                DepositThreshold = 1000m,
                DepositPercent = 10m,
                InstaPayEnabled = true,
                InstaPayAddress = "store@instapay"
            }, current.RowVersion, Admin1Id);

            await using var db = await Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
            CashAccountId = (await db.MoneyAccounts.AsNoTracking().FirstAsync(a => a.Kind == MoneyAccountKind.Cash && a.IsActive)).Id;
            var existingInsta = await db.MoneyAccounts.AsNoTracking().FirstOrDefaultAsync(a => a.Kind == MoneyAccountKind.InstaPay && a.IsActive);
            if (existingInsta is not null)
            {
                InstaPayAccountId = existingInsta.Id;
            }
            else
            {
                var instAcc = new MoneyAccount
                {
                    Id = Guid.CreateVersion7(),
                    Name = "InstaPay Store",
                    Kind = MoneyAccountKind.InstaPay,
                    OpeningBalance = 0m,
                    IsActive = true,
                    SortOrder = 2,
                    CreatedAtUtc = Clock.GetUtcNow().ToUniversalTime()
                };
                db.MoneyAccounts.Add(instAcc);
                await db.SaveChangesAsync();
                InstaPayAccountId = instAcc.Id;
            }
        }

        public HttpClient NewAnonymousClient()
        {
            var client = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(client);
            return client;
        }

        public Task<Dictionary<string, string>> StepUpOwnerAsync() =>
            AdminApiFactory.StepUpAsync(Owner, Factory, "p06-p4-owner@example.test");

        public Task<Dictionary<string, string>> StepUp1Async() =>
            AdminApiFactory.StepUpAsync(Admin1, Factory, "p06-p4-admin1@example.test");

        public async Task<OrderView> ReloadAsync(Guid id) =>
            (await Retail.Orders.GetAdminOrderDetailAsync(id, false)).Order;

        public async Task<decimal> AccountBalanceAsync(Guid accountId)
        {
            await using var db = await Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
            var acc = await db.MoneyAccounts.AsNoTracking().SingleAsync(a => a.Id == accountId);
            var sum = await db.MoneyMovements.AsNoTracking().Where(m => m.AccountId == accountId).SumAsync(m => (decimal?)m.Amount) ?? 0m;
            return decimal.Round(acc.OpeningBalance + sum, 2);
        }

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    private static byte[] TinyPngBytes()
    {
        using var bmp = new SKBitmap(24, 24);
        using (var canvas = new SKCanvas(bmp)) canvas.Clear(SKColors.DarkGreen);
        using var image = SKImage.FromBitmap(bmp);
        using var data = image.Encode(SKEncodedImageFormat.Png, 90);
        return data.ToArray();
    }

    [Fact]
    public async Task Upfront_waive_deposit_treasury_and_report_boundaries_cancel_block_and_non_duplicate_completion_accrual()
    {
        await using var env = await Env.StartAsync(fixture);
        var partner = await env.Retail.CreateAsync("P06 Partner", 20m);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("P06 Upfront GPU", "New", 2, 1200m, 2000m, PartnerId: partner.Id));
        await env.Retail.PublishAsync(item);

        var unitId = (await env.Retail.StockItems.GetAsync(item.Id, true, true)).Units.OrderBy(u => u.ReceivedAtUtc).ThenBy(u => u.Id).First().Id;
        // Create a SaleFixedAmount commission agreement on the unit that FIFO will claim
        using (var scope = env.Factory.Services.CreateScope())
        {
            var comm = scope.ServiceProvider.GetRequiredService<CommissionService>();
            var ben = await comm.CreateBeneficiaryAsync(new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "Sales Broker", "01009998877"));
            await comm.CreateAgreementAsync(new ItemCommissionAgreementRequest(
                ben.Id, null, null, unitId, CommissionBasis.SaleFixedAmount, FixedAmount: 50m), env.Admin1Id);
        }

        var guest = env.NewAnonymousClient();
        using var createResp = await TestSignIn.PostJsonAsync(guest, "/api/v1/orders", new
        {
            customer = new { name = "Upfront Buyer", phone = "01001112233", phoneHasWhatsApp = true },
            fulfillmentMethod = OrderFulfillment.Delivery,
            address = new { governorate = "C", area = "Maadi", street = "Road 9", building = "12" },
            paymentMethod = OrderPaymentMethod.CashOnDelivery,
            items = new[] { new { code = item.Code, quantity = 1 } },
            termsAccepted = true
        });
        Assert.Equal(HttpStatusCode.OK, createResp.StatusCode);
        var custOrder = (await createResp.Content.ReadFromJsonAsync<CustomerOrderView>())!;
        Assert.Equal(2000m, custOrder.Subtotal);
        Assert.Equal(75m, custOrder.DeliveryFee);
        Assert.Equal(2075m, custOrder.Total);
        Assert.Equal(275m, custOrder.UpfrontAmount); // 75 shipping + 200 deposit (10% of 2000)

        var ord = await env.ReloadAsync(custOrder.Id);
        Assert.Equal(200m, ord.DepositAmount);
        var cashBefore = await env.AccountBalanceAsync(env.CashAccountId);

        // Confirm -> Preparing blocked (409) until upfront paid
        using (var conf = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = ord.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, conf.StatusCode);
        ord = await env.ReloadAsync(ord.Id);
        using (var prepBlocked1 = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = ord.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, prepBlocked1.StatusCode);

        // Waive deposit WITHOUT Step-Up -> 403; WITH Owner Step-Up -> 200 (deposit becomes 0, shipping 75 stays!)
        using (var noStepUp = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{ord.Id}/deposit/waive",
            new { reason = "VIP loyal customer", rowVersion = ord.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, noStepUp.StatusCode);

        var stepUp = await env.StepUpOwnerAsync();
        using (var waiveDep = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{ord.Id}/deposit/waive",
            new { reason = "VIP loyal customer", rowVersion = ord.RowVersion }, stepUp))
            Assert.Equal(HttpStatusCode.OK, waiveDep.StatusCode);
        ord = await env.ReloadAsync(ord.Id);
        Assert.Equal(0m, ord.DepositAmount);
        Assert.Equal(75m, ord.UpfrontAmount);
        Assert.Equal(75m, ord.UpfrontDue);

        // Preparing STILL blocked until shipping (75) is collected
        using (var prepBlocked2 = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = ord.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, prepBlocked2.StatusCode);

        // Collect 75 shipping upfront -> treasury updates IMMEDIATELY, BusinessReport STILL 0, Preparing now allowed!
        using (var payShip = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 75m, note = "Upfront shipping", rowVersion = ord.RowVersion, moneyAccountId = env.CashAccountId }))
            Assert.Equal(HttpStatusCode.OK, payShip.StatusCode);
        Assert.Equal(cashBefore + 75m, await env.AccountBalanceAsync(env.CashAccountId));
        var today = DateOnly.FromDateTime(env.Clock.GetUtcNow().UtcDateTime);
        using (var scope = env.Factory.Services.CreateScope())
        {
            var report = await scope.ServiceProvider.GetRequiredService<BusinessReportService>().BuildReportAsync(today, today);
            Assert.Equal(0m, report.GrossSales);
            Assert.Equal(0, report.CompletedOrders);
        }

        // Pre-delivery cancellation with netPaid == 75 > 0 remains blocked (409 — P06-DEC-02)
        ord = await env.ReloadAsync(ord.Id);
        using (var cancelPaidBlocked = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = ord.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, cancelPaidBlocked.StatusCode);

        // Preparing -> Shipped -> Delivered -> collect remaining 2000 -> concurrent CompleteOrder x2
        foreach (var st in new[] { OrderStatus.Preparing, OrderStatus.Shipped, OrderStatus.Delivered })
        {
            ord = await env.ReloadAsync(ord.Id);
            using var mv = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/status",
                new { status = st, rowVersion = ord.RowVersion });
            Assert.Equal(HttpStatusCode.OK, mv.StatusCode);
        }
        ord = await env.ReloadAsync(ord.Id);
        using (var payRest = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 2000m, note = "COD collected", rowVersion = ord.RowVersion, moneyAccountId = env.CashAccountId }))
            Assert.Equal(HttpStatusCode.OK, payRest.StatusCode);
        Assert.Equal(cashBefore + 2075m, await env.AccountBalanceAsync(env.CashAccountId));

        ord = await env.ReloadAsync(ord.Id);
        var compPair = await Task.WhenAll(
            TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/complete", new { rowVersion = ord.RowVersion }),
            TestSignIn.PostJsonAsync(env.Admin2, $"/api/v1/admin/retail/orders/{ord.Id}/complete", new { rowVersion = ord.RowVersion }));
        using var cp1 = compPair[0];
        using var cp2 = compPair[1];
        Assert.NotEqual(HttpStatusCode.InternalServerError, cp1.StatusCode);
        Assert.NotEqual(HttpStatusCode.InternalServerError, cp2.StatusCode);
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict], new[] { cp1.StatusCode, cp2.StatusCode }.OrderBy(x => (int)x).ToArray());

        // Business report, partner earnings, and commission ledger must each show the order EXACTLY ONCE!
        using (var scope = env.Factory.Services.CreateScope())
        {
            var report = await scope.ServiceProvider.GetRequiredService<BusinessReportService>().BuildReportAsync(today, today);
            Assert.Equal(1, report.CompletedOrders);
            Assert.Equal(2075m, report.GrossSales);
        }
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            Assert.Equal(1, await db.PartnerEarnings.CountAsync(e => e.OrderId == ord.Id));
            Assert.Equal(1, await db.CommissionLedgerEntries.CountAsync(e => e.OrderId == ord.Id));
        }
    }

    [Fact]
    public async Task P06_BUG_15_order_payment_idempotency_body_and_header_prevent_duplicate_collection_and_detect_conflict()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("Idempotent Pay GPU", 2, 1000m);
        var ord = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        ord = await env.Retail.StatusesAsync(ord, [OrderStatus.Confirmed]);
        var cashBefore = await env.AccountBalanceAsync(env.CashAccountId);

        // Two concurrent HTTP sessions posting the exact same payment idempotencyKey
        const string key1 = "p06-pay-race-001";
        var body = new
        {
            method = OrderPaymentMethod.Cash,
            amount = 400m,
            note = "First installment",
            rowVersion = ord.RowVersion,
            moneyAccountId = env.CashAccountId,
            idempotencyKey = key1
        };
        var pair = await Task.WhenAll(
            TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/payments", body),
            TestSignIn.PostJsonAsync(env.Admin2, $"/api/v1/admin/retail/orders/{ord.Id}/payments", body));
        using var r1 = pair[0];
        using var r2 = pair[1];
        Assert.Equal(HttpStatusCode.OK, r1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, r2.StatusCode);

        // Sequential retry with old RowVersion + same key -> still 200 OK, zero duplicate posting!
        using var retry = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/payments", body);
        Assert.Equal(HttpStatusCode.OK, retry.StatusCode);

        var after1 = await env.ReloadAsync(ord.Id);
        Assert.Equal(400m, after1.PaidAmount);
        Assert.Single(after1.Payments);
        Assert.Equal(cashBefore + 400m, await env.AccountBalanceAsync(env.CashAccountId));
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
            Assert.Equal(1, await db.MoneyMovements.CountAsync(m => m.Source == MoneySource.Sale && m.Reference == ord.Reference));

        // Same key with DIFFERENT amount -> 409 IDEMPOTENCY_KEY_CONFLICT
        using var conflict = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/payments", new
        {
            method = OrderPaymentMethod.Cash,
            amount = 500m,
            note = "Mutated",
            rowVersion = after1.RowVersion,
            moneyAccountId = env.CashAccountId,
            idempotencyKey = key1
        });
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        using (var doc = JsonDocument.Parse(await conflict.Content.ReadAsStringAsync()))
            Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", doc.RootElement.GetProperty("code").GetString());

        // Header Idempotency-Key works when body omits it
        var headerBody = new
        {
            method = OrderPaymentMethod.Cash,
            amount = 600m,
            note = "Final installment",
            rowVersion = after1.RowVersion,
            moneyAccountId = env.CashAccountId
        };
        using var h1 = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/payments", headerBody,
            new Dictionary<string, string> { ["Idempotency-Key"] = "p06-pay-header-002" });
        using var h2 = await TestSignIn.PostJsonAsync(env.Admin2, $"/api/v1/admin/retail/orders/{ord.Id}/payments", headerBody,
            new Dictionary<string, string> { ["Idempotency-Key"] = "p06-pay-header-002" });
        Assert.Equal(HttpStatusCode.OK, h1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, h2.StatusCode);
        var finalOrd = await env.ReloadAsync(ord.Id);
        Assert.Equal(1000m, finalOrd.PaidAmount);
        Assert.Equal(PaymentStatus.Paid, finalOrd.PaymentStatus);
        Assert.Equal(2, finalOrd.Payments.Count);

        // Mismatched body + header returns 400
        using var badHeader = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/payments", new
        {
            method = OrderPaymentMethod.Cash,
            amount = 10m,
            rowVersion = finalOrd.RowVersion,
            idempotencyKey = "key-body"
        }, new Dictionary<string, string> { ["Idempotency-Key"] = "key-header" });
        Assert.Equal(HttpStatusCode.BadRequest, badHeader.StatusCode);
    }

    [Fact]
    public async Task P06_BUG_16_payment_method_must_match_money_account_kind_and_failed_payment_leaves_zero_partial_effects()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("Vault Match GPU", 1, 1000m);
        var ord = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        ord = await env.Retail.StatusesAsync(ord, [OrderStatus.Confirmed]);
        var cashBefore = await env.AccountBalanceAsync(env.CashAccountId);

        // P06-BUG-16: InstaPay payment into Cash account must be rejected with 400 and leave 0 side effects!
        using var mismatch = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/payments", new
        {
            method = OrderPaymentMethod.InstaPay,
            amount = 500m,
            rowVersion = ord.RowVersion,
            moneyAccountId = env.CashAccountId
        });
        Assert.Equal(HttpStatusCode.BadRequest, mismatch.StatusCode);
        Assert.Contains("The selected money account does not match the payment method.", await mismatch.Content.ReadAsStringAsync(), StringComparison.Ordinal);

        // Over-remaining payment rejected with 400
        using var overpay = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/payments", new
        {
            method = OrderPaymentMethod.InstaPay,
            amount = 1001m,
            rowVersion = ord.RowVersion,
            moneyAccountId = env.InstaPayAccountId
        });
        Assert.Equal(HttpStatusCode.BadRequest, overpay.StatusCode);

        // Zero side effects
        var unchanged = await env.ReloadAsync(ord.Id);
        Assert.Equal(0m, unchanged.PaidAmount);
        Assert.Empty(unchanged.Payments);
        Assert.Equal(cashBefore, await env.AccountBalanceAsync(env.CashAccountId));

        // Matching InstaPay account succeeds cleanly
        using var ok = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{ord.Id}/payments", new
        {
            method = OrderPaymentMethod.InstaPay,
            amount = 500m,
            rowVersion = unchanged.RowVersion,
            moneyAccountId = env.InstaPayAccountId
        });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal(500m, await env.AccountBalanceAsync(env.InstaPayAccountId));
    }

    [Fact]
    public async Task P06_BUG_17_18_and_19_guards_block_double_waive_closed_receipt_review_and_refunded_or_completed_payment_updates()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("State Guard SSD", 4, 500m);

        // 1. P06-BUG-17: Double WaivePayment blocked (409) & oversized waiver reason returns 400 (NOT 500)
        var waiveOrd = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        var stepUp = await env.StepUpOwnerAsync();
        using (var tooLongReason = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{waiveOrd.Id}/payment/waive",
            new { reason = new string('r', 501), rowVersion = waiveOrd.RowVersion }, stepUp))
            Assert.Equal(HttpStatusCode.BadRequest, tooLongReason.StatusCode);

        stepUp = await env.StepUpOwnerAsync();
        using (var w1 = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{waiveOrd.Id}/payment/waive",
            new { reason = "Complimentary replacement unit", rowVersion = waiveOrd.RowVersion }, stepUp))
            Assert.Equal(HttpStatusCode.OK, w1.StatusCode);
        waiveOrd = await env.ReloadAsync(waiveOrd.Id);
        Assert.Equal(PaymentStatus.Waived, waiveOrd.PaymentStatus);

        stepUp = await env.StepUpOwnerAsync();
        using (var w2 = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{waiveOrd.Id}/payment/waive",
            new { reason = "Second waiver attempt", rowVersion = waiveOrd.RowVersion }, stepUp))
            Assert.Equal(HttpStatusCode.Conflict, w2.StatusCode);

        // 2. P06-BUG-18: Reviewing a transfer receipt on a Cancelled order must be blocked (409)
        var rcptOrd = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup, payment: OrderPaymentMethod.InstaPay));
        var guest = env.NewAnonymousClient();
        using (var csrfResp = await guest.GetAsync("/api/v1/identity/antiforgery"))
        {
            var csrf = JsonDocument.Parse(await csrfResp.Content.ReadAsStringAsync()).RootElement.GetProperty("requestToken").GetString()!;
            using var form = new MultipartFormDataContent();
            var img = new ByteArrayContent(TinyPngBytes());
            img.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            form.Add(img, "image", "rcpt.png");
            using var req = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/track/{rcptOrd.TrackingToken}/transfer-receipt") { Content = form };
            req.Headers.Add("X-CSRF-TOKEN", csrf);
            using var up = await guest.SendAsync(req);
            Assert.Equal(HttpStatusCode.OK, up.StatusCode);
        }
        rcptOrd = await env.ReloadAsync(rcptOrd.Id);
        using (var cancRcpt = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{rcptOrd.Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = rcptOrd.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, cancRcpt.StatusCode);
        rcptOrd = await env.ReloadAsync(rcptOrd.Id);
        using (var revClosed = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{rcptOrd.Id}/transfer-receipt/review",
            new { approved = true, note = "Late review", rowVersion = rcptOrd.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, revClosed.StatusCode);

        // 3. P06-BUG-19 & P06-BUG-17: Refunded order cannot be reverted via UpdatePaymentAsync OR waived via WaivePaymentAsync
        var refOrd = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        refOrd = await env.Retail.StatusesAsync(refOrd, [OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered]);
        // Partial payment (200 of 500) then return & refund 200 -> PaymentStatus == Refunded while PaidAmount (200) < Total (500)!
        using (var partPay = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{refOrd.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = 200m, rowVersion = refOrd.RowVersion, moneyAccountId = env.CashAccountId }))
            Assert.Equal(HttpStatusCode.OK, partPay.StatusCode);
        var refDet = await env.Retail.Orders.GetAdminOrderDetailAsync(refOrd.Id, false);
        var uRef = Assert.Single(refDet.Units);
        using (var retCr = await TestSignIn.PostJsonAsync(env.Admin1, "/api/v1/admin/retail/returns", new
        {
            orderId = refOrd.Id,
            orderItemId = uRef.OrderItemId,
            unitId = uRef.UnitId,
            refundAmount = 200m,
            reason = "Refunded partial"
        }))
        {
            Assert.Equal(HttpStatusCode.OK, retCr.StatusCode);
            var rv = (await retCr.Content.ReadFromJsonAsync<ReturnView>())!;
            var inspectPath = $"/api/v1/admin/retail/returns/{rv.Id}/inspect";
            var inspection = new ReturnInspectRequest("New", "Sealed", rv.RowVersion, env.CashAccountId);
            using var missingAccount = await TestSignIn.PostJsonAsync(env.Admin1, inspectPath, inspection with { RefundAccountId = null });
            Assert.Equal(HttpStatusCode.BadRequest, missingAccount.StatusCode);
            using var unconfirmed = await TestSignIn.PostJsonAsync(env.Admin1, inspectPath, inspection);
            Assert.Equal(HttpStatusCode.Forbidden, unconfirmed.StatusCode);
            var beforeInspection = await env.ReloadAsync(refOrd.Id);
            Assert.Equal(0m, beforeInspection.RefundedAmount);

            using var insp = await TestSignIn.PostJsonAsync(env.Admin1, inspectPath, inspection, await env.StepUp1Async());
            Assert.Equal(HttpStatusCode.OK, insp.StatusCode);
        }
        refOrd = await env.ReloadAsync(refOrd.Id);
        Assert.Equal(PaymentStatus.Refunded, refOrd.PaymentStatus);

        // UpdatePaymentAsync on Refunded -> 409!
        using (var revRefunded = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{refOrd.Id}/payment",
            new { paymentStatus = PaymentStatus.PendingVerification, notes = "Should fail", rowVersion = refOrd.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, revRefunded.StatusCode);

        // WaivePaymentAsync on Refunded -> 409!
        stepUp = await env.StepUpOwnerAsync();
        using (var waiveRefunded = await TestSignIn.PostJsonAsync(env.Owner, $"/api/v1/admin/retail/orders/{refOrd.Id}/payment/waive",
            new { reason = "Trying to waive refunded order", rowVersion = refOrd.RowVersion }, stepUp))
            Assert.Equal(HttpStatusCode.Conflict, waiveRefunded.StatusCode);

        // Oversized notes on UpdatePaymentAsync -> 400 (NOT 500)
        var openOrd = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        using (var tooLongNotes = await TestSignIn.PostJsonAsync(env.Admin1, $"/api/v1/admin/retail/orders/{openOrd.Id}/payment",
            new { paymentStatus = PaymentStatus.PendingVerification, notes = new string('n', 2001), rowVersion = openOrd.RowVersion }))
            Assert.Equal(HttpStatusCode.BadRequest, tooLongNotes.StatusCode);
    }

    [Fact]
    public async Task M84_to_M85_migration_upgrades_legacy_payments_cleanly_with_no_pending_model_changes()
    {
        var dbName = $"p06_m85_mig_{Guid.NewGuid():N}";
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
            await before.GetService<IMigrator>().MigrateAsync("20261219220001_M84_OrderCheckoutIdempotency");
            await before.Database.ExecuteSqlRawAsync("""
                INSERT INTO store_orders (
                    id, reference, tracking_token, channel, customer_name, phone_number, phone_has_whatsapp,
                    fulfillment_method, status, payment_status, payment_method, payment_required,
                    subtotal, coupon_discount, delivery_fee, total, upfront_amount, deposit_amount,
                    paid_amount, refunded_amount, is_blacklisted, reservation_auto_release,
                    created_at_utc, updated_at_utc, row_version
                ) VALUES (
                    '01950000-0000-7000-8000-000000000085', 'MAS-20261219-000085', 'legacy-track-m85', 'Online',
                    'Legacy Pay Buyer', '01001113333', true, 'Pickup', 'Delivered', 'Paid', 'CashOnDelivery', false,
                    500.00, 0.00, 0.00, 500.00, 0.00, 0.00, 500.00, 0.00, false, false,
                    TIMESTAMPTZ '2026-12-19 10:00:00+00', TIMESTAMPTZ '2026-12-19 10:00:00+00', 2
                );
                INSERT INTO order_payments (
                    id, order_id, method, amount, created_at_utc
                ) VALUES (
                    '01950000-0000-7000-8000-000000000185', '01950000-0000-7000-8000-000000000085', 'Cash', 500.00,
                    TIMESTAMPTZ '2026-12-19 10:05:00+00'
                );
                """);
        }

        await using (var after = db.CreateRetailContext())
        {
            await after.Database.MigrateAsync();
            Assert.False(after.Database.HasPendingModelChanges());
            var pay = await after.OrderPayments.AsNoTracking()
                .SingleAsync(p => p.Id == Guid.Parse("01950000-0000-7000-8000-000000000185"));
            Assert.Equal(500m, pay.Amount);
            Assert.Null(pay.IdempotencyKey);
        }
    }
}
