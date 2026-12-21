using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SkiaSharp;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 06 Package 3: Delivery vs Pickup status flows, serial delivery enforcement (P04-DEC-01..02),
/// legacy pre-M81/M82 orders, completion permission, Delivered->Cancelled with returns guard (P06-BUG-12),
/// notes length validation (P06-BUG-13), RowVersion & idempotent repeat, customer self-cancel, and custom-role permissions (P06-BUG-14).
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase06Package3StatusesAndPermissionsTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private sealed class Env(OwnerBootstrapDatabase database, IdentityLoginApiFactory factory, MutableTimeProvider clock) : IAsyncDisposable
    {
        private readonly List<HttpClient> _clients = [];
        public OwnerBootstrapDatabase Database { get; } = database;
        public IdentityLoginApiFactory Factory { get; } = factory;
        public MutableTimeProvider Clock { get; } = clock;
        public RetailTestServices Retail { get; } = database.CreateRetailServices(clock);
        public Guid SuperAdminId { get; private set; }
        public HttpClient SuperAdmin { get; private set; } = null!;
        public Guid CashAccountId { get; private set; }

        public static async Task<Env> StartAsync(OwnerBootstrapPostgreSqlFixture fixture)
        {
            var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 15, 0, 0, TimeSpan.Zero));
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
            SuperAdminId = await AdminApiFactory.StaffAsync(Database, "p06-p3-super@example.test",
                "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.CompleteOrder",
                "Sales.ProcessReturn", "Sales.ViewCustomerContact", "Finance.VerifyPayment", "Finance.ViewVaults", "Finance.Disburse",
                "Inventory.View", "Inventory.ViewCosts", "Inventory.ViewSerials", "Inventory.StockAdjust");
            SuperAdmin = await AdminApiFactory.SignedInAsync(Factory, "p06-p3-super@example.test");
            _clients.Add(SuperAdmin);

            using var scope = Factory.Services.CreateScope();
            var policies = scope.ServiceProvider.GetRequiredService<ContentPolicyService>();
            var created = await policies.CreateVersionAsync("Terms");
            var saved = await policies.UpdateAsync(created.Id, new PolicyInput("الشروط", "Terms", "نص", "Body", created.RowVersion));
            await policies.PublishAsync(saved.Id, saved.RowVersion);

            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Controls with { GuestCheckoutEnabled = true }, current.RowVersion, SuperAdminId);
            current = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(current.Payment with
            {
                ShippingPaidUpfront = false,
                DepositRequired = false,
                InstaPayEnabled = true,
                InstaPayAddress = "store@instapay"
            }, current.RowVersion, SuperAdminId);

            await using var db = await Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync();
            CashAccountId = (await db.MoneyAccounts.AsNoTracking().FirstAsync(a => a.Kind == MoneyAccountKind.Cash && a.IsActive)).Id;
        }

        public async Task<HttpClient> SignInExistingAsync(string email)
        {
            var client = await AdminApiFactory.SignedInAsync(Factory, email);
            _clients.Add(client);
            return client;
        }

        public async Task<(HttpClient Client, Guid AccountId)> NewCustomerClientAsync(string email)
        {
            var accountId = await EmailCodeSignInTests.CreateAccountAsync(Database, email, verified: true, active: true, roleCode: "customer");
            var client = await AdminApiFactory.SignedInAsync(Factory, email);
            _clients.Add(client);
            return (client, accountId);
        }

        public HttpClient NewAnonymousClient()
        {
            var client = Factory.CreatePreflightedClient(new() { HandleCookies = true });
            _clients.Add(client);
            return client;
        }

        public async Task<AdminOrderDetailView> DetailAsync(Guid id) =>
            await Retail.Orders.GetAdminOrderDetailAsync(id, includeSerials: true, includeContact: true, includeCosts: true, canEditSerials: true);

        public async ValueTask DisposeAsync()
        {
            foreach (var client in _clients) client.Dispose();
            await Factory.DisposeAsync();
        }
    }

    private static byte[] TinyPngBytes()
    {
        using var bmp = new SKBitmap(32, 32);
        using (var canvas = new SKCanvas(bmp)) canvas.Clear(SKColors.SteelBlue);
        using var image = SKImage.FromBitmap(bmp);
        using var data = image.Encode(SKEncodedImageFormat.Png, 90);
        return data.ToArray();
    }

    [Fact]
    public async Task Delivery_and_Pickup_paths_serial_enforcement_legacy_orders_RowVersion_repeat_and_customer_cancel()
    {
        await using var env = await Env.StartAsync(fixture);
        var noSerialItem = await env.Retail.PublishedItemAsync("NoSerial PSU", 5, 1000m);

        // Turn ON RequireSerialOrReasonOnDelivery
        using (var scope = env.Factory.Services.CreateScope())
        {
            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var cur = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(cur.Sales with { RequireSerialOrReasonOnDelivery = true }, cur.RowVersion, env.SuperAdminId);
        }

        // 1. Delivery path: invalid jumps rejected (409), Completed via /status rejected (400), serial enforcement (409 -> 200 with reason)
        var delOrder = await env.Retail.CheckoutAsync(Checkout([StockLine(noSerialItem.Id, 1)], OrderFulfillment.Delivery, email: "del@example.test"),
            Policy() with { UpfrontFor = (_, _) => 0m });
        using (var badJump = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = delOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, badJump.StatusCode);
        using (var badComp = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/status",
            new { status = OrderStatus.Completed, rowVersion = delOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.BadRequest, badComp.StatusCode);

        using (var r = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = delOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        var confirmed = (await env.DetailAsync(delOrder.Id)).Order;

        // Idempotent same-status repeat with CURRENT RowVersion -> 200 OK, NO rowVersion bump, NO duplicate event/email
        using (var repeat = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = confirmed.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, repeat.StatusCode);
        var afterRepeat = (await env.DetailAsync(delOrder.Id)).Order;
        Assert.Equal(confirmed.RowVersion, afterRepeat.RowVersion);
        Assert.Single(afterRepeat.Events, e => e.EventType == "Status:Confirmed");

        // Stale RowVersion -> 409
        using (var stale = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = delOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);

        // Delivery cannot jump Preparing -> Delivered (must go Shipped first)
        using (var prep = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = afterRepeat.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, prep.StatusCode);
        var preparing = (await env.DetailAsync(delOrder.Id)).Order;
        using (var skipShip = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/status",
            new { status = OrderStatus.Delivered, rowVersion = preparing.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, skipShip.StatusCode);

        using (var ship = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/status",
            new { status = OrderStatus.Shipped, rowVersion = preparing.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, ship.StatusCode);
        var shippedDetail = await env.DetailAsync(delOrder.Id);
        var unitId = Assert.Single(shippedDetail.Units).UnitId;

        // Missing serial with enforcement ON -> 409 SERIAL_REASON_REQUIRED
        using (var blockedDel = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/status",
            new { status = OrderStatus.Delivered, rowVersion = shippedDetail.Order.RowVersion }))
        {
            Assert.Equal(HttpStatusCode.Conflict, blockedDel.StatusCode);
            using var doc = JsonDocument.Parse(await blockedDel.Content.ReadAsStringAsync());
            Assert.Equal("SERIAL_REASON_REQUIRED", doc.RootElement.GetProperty("code").GetString());
        }

        // Providing missingSerialReasons allows delivery, snapshots & locks serial editing
        using (var okDel = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/status", new
        {
            status = OrderStatus.Delivered,
            rowVersion = shippedDetail.Order.RowVersion,
            missingSerialReasons = new[] { new { unitId, reason = "Bulk OEM tray unit has no serial label" } }
        }))
            Assert.Equal(HttpStatusCode.OK, okDel.StatusCode);
        var deliveredDetail = await env.DetailAsync(delOrder.Id);
        Assert.Equal("Bulk OEM tray unit has no serial label", Assert.Single(deliveredDetail.Units).MissingSerialReason);
        Assert.False(Assert.Single(deliveredDetail.Units).SerialEditable);

        // Post-delivery serial edit -> 409
        using (var postEdit = await TestSignIn.SendJsonAsync(env.SuperAdmin, HttpMethod.Put, $"/api/v1/admin/retail/units/{unitId}/serial",
            new { serialNumber = "SN-TOO-LATE" }))
            Assert.Equal(HttpStatusCode.Conflict, postEdit.StatusCode);

        // Pay and Complete
        using (var pay = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = deliveredDetail.Order.Total, rowVersion = deliveredDetail.Order.RowVersion, moneyAccountId = env.CashAccountId }))
            Assert.Equal(HttpStatusCode.OK, pay.StatusCode);
        var paidDel = (await env.DetailAsync(delOrder.Id)).Order;
        using (var comp = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{delOrder.Id}/complete",
            new { rowVersion = paidDel.RowVersion, notes = "Closed smoothly" }))
            Assert.Equal(HttpStatusCode.OK, comp.StatusCode);
        Assert.Equal(OrderStatus.Completed, (await env.DetailAsync(delOrder.Id)).Order.Status);

        // 2. Pickup path: rejects Shipped (409), allows Preparing -> Delivered; pre-delivery serial edit works!
        var pickupOrder = await env.Retail.CheckoutAsync(Checkout([StockLine(noSerialItem.Id, 1)], OrderFulfillment.Pickup));
        using (var c = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{pickupOrder.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = pickupOrder.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, c.StatusCode);
        var pConf = await env.DetailAsync(pickupOrder.Id);
        var pUnitId = Assert.Single(pConf.Units).UnitId;
        Assert.True(Assert.Single(pConf.Units).SerialEditable);
        using (var preEdit = await TestSignIn.SendJsonAsync(env.SuperAdmin, HttpMethod.Put, $"/api/v1/admin/retail/units/{pUnitId}/serial",
            new { serialNumber = "SN-PICKUP-001" }))
            Assert.Equal(HttpStatusCode.OK, preEdit.StatusCode);

        using (var pPrep = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{pickupOrder.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = pConf.Order.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, pPrep.StatusCode);
        var pPrepOrd = (await env.DetailAsync(pickupOrder.Id)).Order;
        using (var pShipBad = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{pickupOrder.Id}/status",
            new { status = OrderStatus.Shipped, rowVersion = pPrepOrd.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, pShipBad.StatusCode);
        using (var pDelOk = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{pickupOrder.Id}/status",
            new { status = OrderStatus.Delivered, rowVersion = pPrepOrd.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, pDelOk.StatusCode);
        Assert.Equal("SN-PICKUP-001", Assert.Single((await env.DetailAsync(pickupOrder.Id)).Units).SerialNumber);

        // 3. Legacy pre-M81/M82 order (null OriginalUnitPrice & null SerialSnapshotCapturedAtUtc) delivers & completes cleanly
        using (var scope = env.Factory.Services.CreateScope())
        {
            var settings = scope.ServiceProvider.GetRequiredService<StoreSettingsService>();
            var cur = await settings.GetAdminAsync();
            await settings.UpdateSectionAsync(cur.Sales with { RequireSerialOrReasonOnDelivery = false }, cur.RowVersion, env.SuperAdminId);
        }
        var legacyOrder = await env.Retail.CheckoutAsync(Checkout([StockLine(noSerialItem.Id, 1)], OrderFulfillment.Pickup));
        legacyOrder = await env.Retail.StatusesAsync(legacyOrder, [OrderStatus.Confirmed, OrderStatus.Preparing]);
        await using (var db = await env.Factory.Services.GetRequiredService<IDbContextFactory<RetailDbContext>>().CreateDbContextAsync())
        {
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE order_items SET original_unit_price = NULL, offer_unit_price = NULL, offer_discount_amount = NULL WHERE order_id = {legacyOrder.Id}");
        }
        var legFresh = (await env.DetailAsync(legacyOrder.Id)).Order;
        using (var legDel = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{legacyOrder.Id}/status",
            new { status = OrderStatus.Delivered, rowVersion = legFresh.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, legDel.StatusCode);
        var legDelDet = await env.DetailAsync(legacyOrder.Id);
        Assert.True(legDelDet.SerialSummary!.HasMissingSerials);
        using (var legPay = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{legacyOrder.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = legDelDet.Order.Total, rowVersion = legDelDet.Order.RowVersion, moneyAccountId = env.CashAccountId }))
            Assert.Equal(HttpStatusCode.OK, legPay.StatusCode);
        var legPaid = (await env.DetailAsync(legacyOrder.Id)).Order;
        using (var legComp = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{legacyOrder.Id}/complete",
            new { rowVersion = legPaid.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, legComp.StatusCode);

        // 4. Customer self-cancel: allowed in New, blocked in Confirmed (409)
        var (custClient, custId) = await env.NewCustomerClientAsync("selfcancel@example.test");
        var custNew = await env.Retail.CheckoutAsync(Checkout([StockLine(noSerialItem.Id, 1)], OrderFulfillment.Pickup), Policy(custId));
        using (var selfCanc = await TestSignIn.PostJsonAsync(custClient, $"/api/v1/orders/mine/{custNew.Id}/cancel", new { reason = "Changed my mind" }))
            Assert.Equal(HttpStatusCode.OK, selfCanc.StatusCode);
        Assert.Equal(OrderStatus.Cancelled, (await env.DetailAsync(custNew.Id)).Order.Status);

        var custConf = await env.Retail.CheckoutAsync(Checkout([StockLine(noSerialItem.Id, 1)], OrderFulfillment.Pickup), Policy(custId));
        custConf = await env.Retail.StatusesAsync(custConf, [OrderStatus.Confirmed]);
        using (var selfBlocked = await TestSignIn.PostJsonAsync(custClient, $"/api/v1/orders/mine/{custConf.Id}/cancel", new { reason = "Too late" }))
            Assert.Equal(HttpStatusCode.Conflict, selfBlocked.StatusCode);
    }

    [Fact]
    public async Task P06_BUG_12_delivered_order_with_return_cannot_be_cancelled_while_unreturned_unpaid_delivered_order_cancels_cleanly()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("ReturnCancel Guard GPU", 3, 1000m);

        // Order A: 2 units, delivered & paid (2000 EGP). Open return for unit 1 and inspect it for full 2000 (or 1000+1000)
        var ordA = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 2)], OrderFulfillment.Pickup));
        ordA = await env.Retail.StatusesAsync(ordA, [OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered]);
        using (var payA = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{ordA.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = ordA.Total, rowVersion = ordA.RowVersion, moneyAccountId = env.CashAccountId }))
            Assert.Equal(HttpStatusCode.OK, payA.StatusCode);
        var detA = await env.DetailAsync(ordA.Id);
        var unit1 = detA.Units[0];
        var unit2 = detA.Units[1];

        // Open return for unit 1 (PendingInspection) and unit 2? Even with 1 return inspected (or PendingInspection on unpaid order):
        // Case 1: Unpaid delivered order with a PendingInspection return must NOT be cancellable!
        var ordUnpaidWithReturn = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        ordUnpaidWithReturn = await env.Retail.StatusesAsync(ordUnpaidWithReturn, [OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered]);
        var detUnpaid = await env.DetailAsync(ordUnpaidWithReturn.Id);
        var uUnpaid = Assert.Single(detUnpaid.Units);
        using (var retCreate = await TestSignIn.PostJsonAsync(env.SuperAdmin, "/api/v1/admin/retail/returns", new
        {
            orderId = ordUnpaidWithReturn.Id,
            orderItemId = uUnpaid.OrderItemId,
            unitId = uUnpaid.UnitId,
            refundAmount = 0m,
            reason = "Defective on arrival"
        }))
            Assert.Equal(HttpStatusCode.OK, retCreate.StatusCode);

        // P06-BUG-12: Cancelling Delivered order that has a non-rejected OrderReturn must fail 409!
        var freshUnpaid = (await env.DetailAsync(ordUnpaidWithReturn.Id)).Order;
        using (var cancWithReturn = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{ordUnpaidWithReturn.Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = freshUnpaid.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, cancWithReturn.StatusCode);

        // Case 2: Delivered paid order where unit 1 & unit 2 were returned/inspected (so netPaid == 0) must ALSO fail 409 on cancel!
        using (var r1 = await TestSignIn.PostJsonAsync(env.SuperAdmin, "/api/v1/admin/retail/returns", new
        {
            orderId = ordA.Id,
            orderItemId = unit1.OrderItemId,
            unitId = unit1.UnitId,
            refundAmount = 1000m,
            reason = "Customer return unit 1"
        }))
        {
            Assert.Equal(HttpStatusCode.OK, r1.StatusCode);
            var rv1 = (await r1.Content.ReadFromJsonAsync<ReturnView>())!;
            using var insp1 = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/returns/{rv1.Id}/inspect",
                new { condition = "Scrap", notes = "Broken", rowVersion = rv1.RowVersion, refundAccountId = env.CashAccountId },
                await AdminApiFactory.StepUpAsync(env.SuperAdmin, env.Factory, "p06-p3-super@example.test"));
            Assert.Equal(HttpStatusCode.OK, insp1.StatusCode);
        }
        using (var r2 = await TestSignIn.PostJsonAsync(env.SuperAdmin, "/api/v1/admin/retail/returns", new
        {
            orderId = ordA.Id,
            orderItemId = unit2.OrderItemId,
            unitId = unit2.UnitId,
            refundAmount = 1000m,
            reason = "Customer return unit 2"
        }))
        {
            Assert.Equal(HttpStatusCode.OK, r2.StatusCode);
            var rv2 = (await r2.Content.ReadFromJsonAsync<ReturnView>())!;
            using var insp2 = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/returns/{rv2.Id}/inspect",
                new { condition = "New", notes = "Sealed", rowVersion = rv2.RowVersion, refundAccountId = env.CashAccountId },
                await AdminApiFactory.StepUpAsync(env.SuperAdmin, env.Factory, "p06-p3-super@example.test"));
            Assert.Equal(HttpStatusCode.OK, insp2.StatusCode);
        }
        var freshA = (await env.DetailAsync(ordA.Id)).Order;
        Assert.Equal(freshA.PaidAmount, freshA.RefundedAmount);
        using (var cancAfterReturns = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{ordA.Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = freshA.RowVersion }))
            Assert.Equal(HttpStatusCode.Conflict, cancAfterReturns.StatusCode);

        // Case 3: Unpaid Delivered order with 0 returns cancels cleanly: voids warranties, releases unit, marks invoice Void
        var cleanItem = await env.Retail.PublishedItemAsync("CleanCancel GPU", 1, 900m);
        var ordClean = await env.Retail.CheckoutAsync(Checkout([StockLine(cleanItem.Id, 1)], OrderFulfillment.Pickup));
        ordClean = await env.Retail.StatusesAsync(ordClean, [OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered]);
        using (var cancClean = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{ordClean.Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = ordClean.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, cancClean.StatusCode);

        Assert.Equal(1, (await env.Retail.StockItems.GetAsync(cleanItem.Id, true, true)).AvailableCount);
        using var invResp = await env.SuperAdmin.GetAsync($"/api/v1/admin/retail/orders/{ordClean.Id}/invoice");
        Assert.Equal(HttpStatusCode.OK, invResp.StatusCode);
        using var invJson = JsonDocument.Parse(await invResp.Content.ReadAsStringAsync());
        Assert.Equal(InvoiceStatus.Void, invJson.RootElement.GetProperty("invoice").GetProperty("status").GetString());
    }

    [Fact]
    public async Task P06_BUG_13_oversized_notes_on_complete_order_returns_400_instead_of_500()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.PublishedItemAsync("NotesLimit SSD", 1, 500m);
        var ord = await env.Retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], OrderFulfillment.Pickup));
        ord = await env.Retail.StatusesAsync(ord, [OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered]);
        using (var pay = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{ord.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = ord.Total, rowVersion = ord.RowVersion, moneyAccountId = env.CashAccountId }))
            Assert.Equal(HttpStatusCode.OK, pay.StatusCode);
        var fresh = (await env.DetailAsync(ord.Id)).Order;

        // 2001 chars -> 400 BadRequest (NOT 500 DB truncation!)
        using (var tooLong = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{ord.Id}/complete",
            new { rowVersion = fresh.RowVersion, notes = new string('a', 2001) }))
            Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);

        // 2000 chars -> 200 OK
        using (var maxOk = await TestSignIn.PostJsonAsync(env.SuperAdmin, $"/api/v1/admin/retail/orders/{ord.Id}/complete",
            new { rowVersion = fresh.RowVersion, notes = new string('a', 2000) }))
            Assert.Equal(HttpStatusCode.OK, maxOk.StatusCode);
    }

    [Fact]
    public async Task P06_BUG_14_custom_roles_enforce_real_permissions_and_transfer_receipt_access()
    {
        await using var env = await Env.StartAsync(fixture);
        var item = await env.Retail.ReceiveItemAsync(new ReceiptLine("RBAC GPU", "New", 4, 600m, 1100m, SerialNumber: "SN-RBAC-1"));
        await env.Retail.PublishAsync(item);
        // Add 3 more units without serials
        await env.Retail.ReceiveItemAsync(new ReceiptLine("RBAC PSU", "New", 3, 300m, 600m));

        await AdminApiFactory.StaffAsync(env.Database, "p06-viewer@example.test", "Sales.ViewOrders");
        await AdminApiFactory.StaffAsync(env.Database, "p06-pickup@example.test", "Sales.FulfillStorePickup");
        await AdminApiFactory.StaffAsync(env.Database, "p06-approver@example.test", "Sales.ApproveOrder");
        await AdminApiFactory.StaffAsync(env.Database, "p06-finance@example.test", "Finance.VerifyPayment");
        await AdminApiFactory.StaffAsync(env.Database, "p06-completer@example.test", "Sales.CompleteOrder");

        var viewer = await env.SignInExistingAsync("p06-viewer@example.test");
        var pickupRole = await env.SignInExistingAsync("p06-pickup@example.test");
        var approver = await env.SignInExistingAsync("p06-approver@example.test");
        var finance = await env.SignInExistingAsync("p06-finance@example.test");
        var completer = await env.SignInExistingAsync("p06-completer@example.test");

        // Create Delivery InstaPay order + upload transfer receipt via public tracking link
        var delOrd = await env.Retail.CheckoutAsync(
            Checkout([StockLine(item.Id, 1)], OrderFulfillment.Delivery, payment: OrderPaymentMethod.InstaPay, email: "rbac@example.test"),
            Policy() with { UpfrontFor = (_, _) => 0m });
        var guest = env.NewAnonymousClient();
        using (var csrfResp = await guest.GetAsync("/api/v1/identity/antiforgery"))
        {
            var csrfDoc = JsonDocument.Parse(await csrfResp.Content.ReadAsStringAsync());
            var csrf = csrfDoc.RootElement.GetProperty("requestToken").GetString()!;
            using var content = new MultipartFormDataContent();
            var img = new ByteArrayContent(TinyPngBytes());
            img.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            content.Add(img, "image", "receipt.png");
            using var req = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/track/{delOrd.TrackingToken}/transfer-receipt") { Content = content };
            req.Headers.Add("X-CSRF-TOKEN", csrf);
            using var up = await guest.SendAsync(req);
            Assert.Equal(HttpStatusCode.OK, up.StatusCode);
        }

        // 1. Sales.ViewOrders only: can read order with contact/costs/serials redacted; forbidden on writes
        using (var detResp = await viewer.GetAsync($"/api/v1/admin/retail/orders/{delOrd.Id}"))
        {
            Assert.Equal(HttpStatusCode.OK, detResp.StatusCode);
            var det = (await detResp.Content.ReadFromJsonAsync<AdminOrderDetailView>())!;
            Assert.Equal("", det.Order.TrackingToken);
            Assert.Null(det.Order.CustomerEmail);
            Assert.Null(det.Order.Address);
            Assert.Contains("•", det.Order.PhoneNumber);
            Assert.Equal(0m, Assert.Single(det.Order.Items).NetProfit);
        }
        using (var vStat = await TestSignIn.PostJsonAsync(viewer, $"/api/v1/admin/retail/orders/{delOrd.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = delOrd.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, vStat.StatusCode);
        using (var vRev = await TestSignIn.PostJsonAsync(viewer, $"/api/v1/admin/retail/orders/{delOrd.Id}/transfer-receipt/review",
            new { approved = true, rowVersion = delOrd.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, vRev.StatusCode);

        // 2. P06-BUG-14: Finance.VerifyPayment and Sales.ApproveOrder MUST be able to GET /transfer-receipt (while Sales.CompleteOrder gets 403!)
        using (var finRcpt = await finance.GetAsync($"/api/v1/admin/retail/orders/{delOrd.Id}/transfer-receipt"))
            Assert.Equal(HttpStatusCode.OK, finRcpt.StatusCode);
        using (var appRcpt = await approver.GetAsync($"/api/v1/admin/retail/orders/{delOrd.Id}/transfer-receipt"))
            Assert.Equal(HttpStatusCode.OK, appRcpt.StatusCode);
        using (var viewRcpt = await viewer.GetAsync($"/api/v1/admin/retail/orders/{delOrd.Id}/transfer-receipt"))
            Assert.Equal(HttpStatusCode.OK, viewRcpt.StatusCode);
        using (var compRcpt = await completer.GetAsync($"/api/v1/admin/retail/orders/{delOrd.Id}/transfer-receipt"))
            Assert.Equal(HttpStatusCode.Forbidden, compRcpt.StatusCode);

        // Finance reviews transfer receipt -> OK; Finance cannot change status or complete
        var delFresh = (await env.DetailAsync(delOrd.Id)).Order;
        using (var finReview = await TestSignIn.PostJsonAsync(finance, $"/api/v1/admin/retail/orders/{delOrd.Id}/transfer-receipt/review",
            new { approved = true, note = "Matched InstaPay ref", rowVersion = delFresh.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, finReview.StatusCode);
        delFresh = (await env.DetailAsync(delOrd.Id)).Order;
        using (var finStatus = await TestSignIn.PostJsonAsync(finance, $"/api/v1/admin/retail/orders/{delOrd.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = delFresh.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, finStatus.StatusCode);

        // 3. Sales.FulfillStorePickup only: blocked on Delivery (403); allowed on Pickup Confirmed/Preparing/Delivered; blocked on Pickup Cancelled/Complete
        using (var pickOnDel = await TestSignIn.PostJsonAsync(pickupRole, $"/api/v1/admin/retail/orders/{delOrd.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = delFresh.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, pickOnDel.StatusCode);

        var pickupItem = await env.Retail.PublishedItemAsync("Pickup RBAC RAM", 2, 400m);
        var pickOrd = await env.Retail.CheckoutAsync(Checkout([StockLine(pickupItem.Id, 1)], OrderFulfillment.Pickup));
        using (var pc1 = await TestSignIn.PostJsonAsync(pickupRole, $"/api/v1/admin/retail/orders/{pickOrd.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = pickOrd.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, pc1.StatusCode);
        var p1 = (await env.DetailAsync(pickOrd.Id)).Order;
        using (var pcCancel = await TestSignIn.PostJsonAsync(pickupRole, $"/api/v1/admin/retail/orders/{pickOrd.Id}/status",
            new { status = OrderStatus.Cancelled, rowVersion = p1.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, pcCancel.StatusCode);
        using (var pc2 = await TestSignIn.PostJsonAsync(pickupRole, $"/api/v1/admin/retail/orders/{pickOrd.Id}/status",
            new { status = OrderStatus.Preparing, rowVersion = p1.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, pc2.StatusCode);
        var p2 = (await env.DetailAsync(pickOrd.Id)).Order;
        using (var pc3 = await TestSignIn.PostJsonAsync(pickupRole, $"/api/v1/admin/retail/orders/{pickOrd.Id}/status",
            new { status = OrderStatus.Delivered, rowVersion = p2.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, pc3.StatusCode);
        var p3 = (await env.DetailAsync(pickOrd.Id)).Order;

        // Finance pays Pickup order; Approver CANNOT complete (403); Completer CAN complete (200) and CANNOT change status (403)
        using (var finPay = await TestSignIn.PostJsonAsync(finance, $"/api/v1/admin/retail/orders/{pickOrd.Id}/payments",
            new { method = OrderPaymentMethod.Cash, amount = p3.Total, rowVersion = p3.RowVersion, moneyAccountId = env.CashAccountId }))
            Assert.Equal(HttpStatusCode.OK, finPay.StatusCode);
        var p4 = (await env.DetailAsync(pickOrd.Id)).Order;
        using (var appComp = await TestSignIn.PostJsonAsync(approver, $"/api/v1/admin/retail/orders/{pickOrd.Id}/complete",
            new { rowVersion = p4.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, appComp.StatusCode);
        using (var compStatus = await TestSignIn.PostJsonAsync(completer, $"/api/v1/admin/retail/orders/{delOrd.Id}/status",
            new { status = OrderStatus.Confirmed, rowVersion = delFresh.RowVersion }))
            Assert.Equal(HttpStatusCode.Forbidden, compStatus.StatusCode);
        using (var compOk = await TestSignIn.PostJsonAsync(completer, $"/api/v1/admin/retail/orders/{pickOrd.Id}/complete",
            new { rowVersion = p4.RowVersion }))
            Assert.Equal(HttpStatusCode.OK, compOk.StatusCode);
    }
}
