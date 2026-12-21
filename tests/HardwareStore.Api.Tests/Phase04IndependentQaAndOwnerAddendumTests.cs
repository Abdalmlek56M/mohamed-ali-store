using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailReceipts;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 04 Independent QA regression suite (P04-QA-01..05) and Owner Addendum verification (P04-DEC-01..03):
/// - P04-DEC-01: SalesSettings.requireSerialOrReasonOnDelivery (default false), exposed on AdminOrderDetailView.serialSummary,
///   strict 409 SERIAL_REASON_REQUIRED enforcement across Pickup / Delivery / POS / duplicate units / Reserved &amp; DisplayOnly builds,
///   live setting toggle between order open and delivery, retry flow, and historical invoice immutability.
/// - P04-DEC-02: Serial editing strictly gated by Inventory.StockAdjust (Cashier receives 403, keeps zero extra permissions,
///   sees Redacted vs Missing cleanly without serial/cost leaks).
/// - P04-DEC-03: PosPreview.hasMissingSerials early warning (FIFO, duplicate lines, Reserved/DisplayOnly builds, split sales),
///   zero stock mutation/reservation, zero serial/cost leak, and authoritative delivery check on actual allocated units.
/// - P04-QA-01..05: Delivery vs SetUnitSerialAsync concurrency linearizability, return+resale latestOrder selection,
///   DisplayOnly build QuoteService parts, deterministic FIFO &amp; AdminOrderDetailView unit ordering, and null/control-char hardening.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase04IndependentQaAndOwnerAddendumTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly Guid Actor = Guid.NewGuid();
    private static readonly InvoicePolicy TestInvoicePolicy = new("INV", "Test Seller", BusinessZone);
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private sealed class SimpleRetailFactory(string connectionString) : IDbContextFactory<RetailDbContext>
    {
        private readonly DbContextOptions<RetailDbContext> _options =
            new DbContextOptionsBuilder<RetailDbContext>().UseNpgsql(connectionString).Options;
        public RetailDbContext CreateDbContext() => new(_options);
    }

    private static async Task<StoreSettingsAdminView> SetRequireSerialSettingAsync(
        HttpClient ownerClient, IdentityLoginApiFactory factory, string ownerEmail, bool enabled)
    {
        var current = await ownerClient.GetFromJsonAsync<StoreSettingsAdminView>("/api/v1/admin/storefront/settings", JsonOptions);
        Assert.NotNull(current);
        var stepUp = await AdminApiFactory.StepUpAsync(ownerClient, factory, ownerEmail);
        var payload = new StoreSettingsSectionUpdate<SalesSettings>(
            current!.Sales with { RequireSerialOrReasonOnDelivery = enabled },
            current.RowVersion);
        using var response = await TestSignIn.SendJsonAsync(ownerClient, HttpMethod.Put,
            "/api/v1/admin/storefront/settings/sales", payload, stepUp);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<StoreSettingsAdminView>(JsonOptions))!;
    }

    private static async Task<HttpResponseMessage> PostRawJsonAsync(
        HttpClient client, string url, string rawJson, IDictionary<string, string>? headers = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = new StringContent(rawJson, Encoding.UTF8, "application/json")
        };
        request.Headers.Add("X-CSRF-TOKEN", await TestSignIn.CsrfAsync(client));
        foreach (var header in headers ?? new Dictionary<string, string>())
            request.Headers.Add(header.Key, header.Value);
        return await client.SendAsync(request);
    }

    [Fact]
    public async Task P04_DEC_01_and_02_setting_toggle_strict_enforcement_permissions_and_historical_immutability()
    {
        var database = await fixture.CreateDatabaseAsync();
        await using (var retailDb = database.CreateRetailContext())
            Assert.False(retailDb.Database.HasPendingModelChanges());
        await using (var sfDb = database.CreateStorefrontContext())
            Assert.False(sfDb.Database.HasPendingModelChanges());

        var retail = database.CreateRetailServices();
        var item = await retail.PublishedItemAsync("Strict Mode NVMe 1TB", 4, 3000m, cost: 2200m);
        var unitWithSerial = item.Units[0].Id;
        var unitMissing1 = item.Units[1].Id;
        var unitMissing2 = item.Units[2].Id;
        var unitMissing3 = item.Units[3].Id;
        await retail.StockItems.SetUnitSerialAsync(unitWithSerial, new UnitSerialRequest("SN-STRICT-001"), true, true);

        const string ownerEmail = "owner-p04@example.test";
        const string cashierEmail = "cashier-p04@example.test";
        const string invMgrEmail = "invmgr-p04@example.test";
        await AdminApiFactory.StaffAsync(database, ownerEmail,
            "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder", "Inventory.View", "Inventory.ViewSerials", "Inventory.StockAdjust");
        var cashierId = await EmailCodeSignInTests.CreateAccountAsync(database, cashierEmail, verified: true, active: true, roleCode: "Cashier");
        await AdminApiFactory.StaffAsync(database, invMgrEmail, "Inventory.View", "Inventory.StockAdjust");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var owner = await AdminApiFactory.SignedInAsync(factory, ownerEmail);
        using var cashier = await AdminApiFactory.SignedInAsync(factory, cashierEmail);
        using var invMgr = await AdminApiFactory.SignedInAsync(factory, invMgrEmail);

        // 1. Default setting is false (non-blocking warning mode for existing stores).
        var initialSettings = await owner.GetFromJsonAsync<StoreSettingsAdminView>("/api/v1/admin/storefront/settings", JsonOptions);
        Assert.False(initialSettings!.Sales.RequireSerialOrReasonOnDelivery);
        // Cashier cannot read settings endpoint directly, yet sees the setting inside serialSummary.
        Assert.Equal(HttpStatusCode.Forbidden, (await cashier.GetAsync("/api/v1/admin/storefront/settings")).StatusCode);

        // 2. Open Order #1 (Pickup, 2 units: 1 with serial + 1 missing) while setting is FALSE.
        var pickup1 = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 2)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery));
        var prep1 = await retail.StatusesAsync(pickup1, OrderStatus.Confirmed, OrderStatus.Preparing);

        // Cashier sees requireSerialOrReasonOnDelivery == false, Redacted vs Missing cleanly, and NO serialEditable.
        var cashierDetailOffJson = await cashier.GetStringAsync($"/api/v1/admin/retail/orders/{prep1.Id}");
        Assert.DoesNotContain("SN-STRICT-001", cashierDetailOffJson, StringComparison.OrdinalIgnoreCase);
        var cashierDetailOff = JsonSerializer.Deserialize<AdminOrderDetailView>(cashierDetailOffJson, JsonOptions)!;
        Assert.False(cashierDetailOff.SerialSummary!.RequireSerialOrReasonOnDelivery);
        Assert.Equal(1, cashierDetailOff.SerialSummary.WithSerialCount);
        Assert.Equal(1, cashierDetailOff.SerialSummary.MissingSerialCount);
        Assert.All(cashierDetailOff.Units, u => Assert.False(u.SerialEditable));
        Assert.Equal(UnitSerialState.Redacted, cashierDetailOff.Units.Single(u => u.UnitId == unitWithSerial).SerialState);
        Assert.Equal(UnitSerialState.Missing, cashierDetailOff.Units.Single(u => u.UnitId == unitMissing1).SerialState);

        // P04-DEC-02: Cashier is strictly forbidden from editing serials (403) and cannot deliver a Delivery (shipping) order (403);
        // Inventory Manager with Inventory.StockAdjust is allowed to edit serials.
        using var cashierEditRes = await TestSignIn.SendJsonAsync(cashier, HttpMethod.Put,
            $"/api/v1/admin/retail/units/{unitMissing1}/serial", new UnitSerialRequest("SN-CASHIER-FORBIDDEN"));
        Assert.Equal(HttpStatusCode.Forbidden, cashierEditRes.StatusCode);

        var deliveryOnlyOrder = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], fulfillment: OrderFulfillment.Delivery));
        using var cashierShipForbid = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{deliveryOnlyOrder.Id}/status",
            new OrderStatusRequest(OrderStatus.Confirmed, null, deliveryOnlyOrder.RowVersion));
        Assert.Equal(HttpStatusCode.Forbidden, cashierShipForbid.StatusCode);

        // 3. Owner enables requireSerialOrReasonOnDelivery = true AFTER the order was already opened!
        var updatedSettings = await SetRequireSerialSettingAsync(owner, factory, ownerEmail, enabled: true);
        Assert.True(updatedSettings.Sales.RequireSerialOrReasonOnDelivery);

        // Cashier re-reads the open order and immediately sees the live flag = true.
        var cashierDetailOn = await cashier.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{prep1.Id}", JsonOptions);
        Assert.True(cashierDetailOn!.SerialSummary!.RequireSerialOrReasonOnDelivery);

        // 4. Strict delivery rejection: omitted reasons (even with non-empty Notes) -> 409 SERIAL_REASON_REQUIRED + missingUnitIds + formal Arabic.
        using var strictFail1 = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{prep1.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, "General delivery note does NOT satisfy missing-serial reason", prep1.RowVersion),
            new Dictionary<string, string> { ["Accept-Language"] = "ar" });
        Assert.Equal(HttpStatusCode.Conflict, strictFail1.StatusCode);
        using (var doc = JsonDocument.Parse(await strictFail1.Content.ReadAsStringAsync()))
        {
            Assert.Equal(409, doc.RootElement.GetProperty("status").GetInt32());
            Assert.Equal("SERIAL_REASON_REQUIRED", doc.RootElement.GetProperty("code").GetString());
            Assert.Equal("يجب إدخال سبب واضح لكل وحدة بدون رقم تسلسلي قبل التسليم.", doc.RootElement.GetProperty("title").GetString());
            var ids = doc.RootElement.GetProperty("missingUnitIds").EnumerateArray().Select(e => e.GetGuid()).ToList();
            Assert.Equal([unitMissing1], ids);
        }

        // Empty array [] also rejected with 409 SERIAL_REASON_REQUIRED; NO invoice, warranty, or status change written.
        using var strictFail2 = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{prep1.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, prep1.RowVersion, []));
        Assert.Equal(HttpStatusCode.Conflict, strictFail2.StatusCode);
        await using (var db = database.CreateRetailContext())
        {
            Assert.Equal(OrderStatus.Preparing, (await db.Orders.AsNoTracking().SingleAsync(o => o.Id == prep1.Id)).Status);
            Assert.False(await db.Invoices.AsNoTracking().AnyAsync(i => i.OrderId == prep1.Id));
            Assert.False(await db.Warranties.AsNoTracking().AnyAsync(w => w.OrderId == prep1.Id));
        }

        // P04-QA-05: JSON [null] entry returns 400 (never 500), and control character returns 400.
        using var nullElemRes = await PostRawJsonAsync(cashier, $"/api/v1/admin/retail/orders/{prep1.Id}/status",
            $$"""{"status":"Delivered","rowVersion":{{prep1.RowVersion}},"missingSerialReasons":[null]}""");
        Assert.Equal(HttpStatusCode.BadRequest, nullElemRes.StatusCode);

        using var ctrlCharRes = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{prep1.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, prep1.RowVersion,
                [new MissingSerialExceptionInput(unitMissing1, "OEM bulk\u0007pack")]),
            new Dictionary<string, string> { ["Accept-Language"] = "ar" });
        Assert.Equal(HttpStatusCode.BadRequest, ctrlCharRes.StatusCode);
        using (var doc = JsonDocument.Parse(await ctrlCharRes.Content.ReadAsStringAsync()))
            Assert.Equal("يحتوي سبب غياب الرقم التسلسلي على محارف تحكم غير صالحة.", doc.RootElement.GetProperty("title").GetString());

        // 5. Retry with a valid per-unit reason -> 200 OK; reason + actor + timestamp saved and separated from Notes.
        using var deliverOk1 = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{prep1.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, "Counter handover note", prep1.RowVersion,
                [new MissingSerialExceptionInput(unitMissing1, "OEM tray piece without manufacturer serial")]));
        Assert.Equal(HttpStatusCode.OK, deliverOk1.StatusCode);

        var afterDeliver1 = await cashier.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{prep1.Id}", JsonOptions);
        var documentedUnit = afterDeliver1!.Units.Single(u => u.UnitId == unitMissing1);
        Assert.Equal("OEM tray piece without manufacturer serial", documentedUnit.MissingSerialReason);
        Assert.Equal(cashierId, documentedUnit.MissingSerialRecordedByUserAccountId);
        Assert.NotNull(documentedUnit.MissingSerialRecordedAtUtc);
        Assert.Equal(0, afterDeliver1.SerialSummary!.UndocumentedMissingCount);

        // 6. Order #2 (Pickup, 1 missing unit): Inventory Manager adds serial before delivery -> Cashier delivers WITHOUT any reason even in strict mode!
        var pickup2 = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery));
        var prep2 = await retail.StatusesAsync(pickup2, OrderStatus.Confirmed, OrderStatus.Preparing);
        var prep2UnitId = Assert.Single((await retail.Orders.GetAdminOrderDetailAsync(prep2.Id, includeSerials: true)).Units).UnitId;
        Assert.Equal(unitMissing2, prep2UnitId);

        using var invMgrEditRes = await TestSignIn.SendJsonAsync(invMgr, HttpMethod.Put,
            $"/api/v1/admin/retail/units/{unitMissing2}/serial", new UnitSerialRequest("SN-FILLED-BY-INVMGR"));
        Assert.Equal(HttpStatusCode.OK, invMgrEditRes.StatusCode);

        using var deliverOk2 = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{prep2.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, prep2.RowVersion));
        Assert.Equal(HttpStatusCode.OK, deliverOk2.StatusCode);

        // 7. Owner turns setting back OFF -> Order #3 (missing serial) delivers cleanly without reasons, and historical invoices remain unchanged.
        await SetRequireSerialSettingAsync(owner, factory, ownerEmail, enabled: false);
        var pickup3 = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery));
        var prep3 = await retail.StatusesAsync(pickup3, OrderStatus.Confirmed, OrderStatus.Preparing);
        Assert.Equal(unitMissing3, Assert.Single((await retail.Orders.GetAdminOrderDetailAsync(prep3.Id, includeSerials: true)).Units).UnitId);

        // Invalid reasons (blank) are STILL rejected when setting is OFF.
        using var invalidWhileOff = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{prep3.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, prep3.RowVersion, [new MissingSerialExceptionInput(unitMissing3, "   ")]));
        Assert.Equal(HttpStatusCode.BadRequest, invalidWhileOff.StatusCode);

        using var deliverOk3 = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{prep3.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, "Delivered with setting OFF", prep3.RowVersion));
        Assert.Equal(HttpStatusCode.OK, deliverOk3.StatusCode);

        // Toggle setting ON again and verify historical Order #1 & Order #3 invoices remain untouched & readable.
        await SetRequireSerialSettingAsync(owner, factory, ownerEmail, enabled: true);
        var retailFactory = new SimpleRetailFactory(database.ConnectionString);
        var invoices = new InvoiceService(retailFactory, new MutableTimeProvider(DateTimeOffset.UtcNow));
        var inv1 = await invoices.GetForOrderAsync(prep1.Id);
        var inv3 = await invoices.GetForOrderAsync(prep3.Id);
        Assert.Contains(inv1.Lines.SelectMany(l => l.Parts), p => p.SerialNumber == "SN-STRICT-001" && p.SerialState == UnitSerialState.Present);
        Assert.Contains(inv1.Lines.SelectMany(l => l.Parts), p => p.SerialNumber is null && p.SerialState == UnitSerialState.Missing);
        Assert.Single(inv3.Lines.SelectMany(l => l.Parts), p => p.SerialNumber is null && p.SerialState == UnitSerialState.Missing);
    }

    [Fact]
    public async Task P04_DEC_01_strict_mode_covers_delivery_pos_duplicate_units_and_reserved_and_display_only_builds()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var categoryId = Guid.NewGuid();
        var cash = (await retail.Money.ListAsync()).First();

        // Stock items:
        // - dupItem (qty 2, both missing serials -> tests duplicate units & partial-reason rollback)
        // - shipItem (qty 1, missing serial -> tests Delivery/shipping order)
        // - posItem (qty 1, missing serial -> tests POS order)
        // - resCpu (serial) + resRam (missing) -> Reserved build
        // - dispCpu (serial) + dispRam (missing) -> DisplayOnly build
        var dupItem = await retail.PublishedItemAsync("Dup Cable", 2, 200m, cost: 80m);
        var shipItem = await retail.PublishedItemAsync("Ship Mouse", 1, 800m, cost: 500m);
        var posItem = await retail.PublishedItemAsync("POS Keyboard", 1, 1200m, cost: 700m);
        var resCpu = await retail.PublishedItemAsync("Reserved CPU", 1, 5000m, cost: 4000m);
        var resRam = await retail.PublishedItemAsync("Reserved RAM", 1, 1500m, cost: 1000m);
        var dispCpuItem = await retail.ReceiveItemAsync(new ReceiptLine("Display CPU", "New", 1, 4000m, 5000m, CategoryId: categoryId));
        await retail.PublishAsync(dispCpuItem);
        var dispCpu = await retail.StockItems.GetAsync(dispCpuItem.Id, true, true);
        var dispRamItem = await retail.ReceiveItemAsync(new ReceiptLine("Display RAM", "New", 1, 1000m, 1500m, CategoryId: categoryId));
        await retail.PublishAsync(dispRamItem);
        var dispRam = await retail.StockItems.GetAsync(dispRamItem.Id, true, true);

        await retail.StockItems.SetUnitSerialAsync(resCpu.Units[0].Id, new UnitSerialRequest("SN-RES-CPU"), true, true);
        await retail.StockItems.SetUnitSerialAsync(dispCpu.Units[0].Id, new UnitSerialRequest("SN-DISP-CPU"), true, true);

        var reservedBuild = await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Reserved Strict Rig", [resCpu.Units[0].Id, resRam.Units[0].Id]));
        reservedBuild = await retail.Assemblies.UpdateAssemblyAsync(reservedBuild.Id,
            new AssemblyUpdateRequest(reservedBuild.Name, "تجميعة محجوزة", "Reserved Strict Rig", 6200m, reservedBuild.RowVersion));
        reservedBuild = await retail.Assemblies.SetAssemblyPublishedAsync(reservedBuild.Id, true, reservedBuild.RowVersion);

        var displayBuild = await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Display Strict Rig", null));
        displayBuild = await retail.Assemblies.UpdateAssemblyAsync(displayBuild.Id,
            new AssemblyUpdateRequest(displayBuild.Name, "تجميعة عرض", "Display Strict Rig", 6200m, displayBuild.RowVersion, StockMode: AssemblyStockMode.DisplayOnly));
        displayBuild = await retail.Parts.SetPlannedPartsAsync(displayBuild.Id, new AssemblyPlannedPartsRequest([
            new PlannedPartInput(null, dispCpu.ModelName, categoryId, null, 5000m, dispCpu.Id),
            new PlannedPartInput(null, dispRam.ModelName, categoryId, null, 1500m, dispRam.Id)
        ], displayBuild.RowVersion));
        displayBuild = await retail.Assemblies.SetAssemblyPublishedAsync(displayBuild.Id, true, displayBuild.RowVersion);

        const string ownerEmail = "owner-paths@example.test";
        await AdminApiFactory.StaffAsync(database, ownerEmail,
            "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder", "Sales.CreatePOS", "Inventory.View", "Inventory.ViewSerials");
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var owner = await AdminApiFactory.SignedInAsync(factory, ownerEmail);
        await SetRequireSerialSettingAsync(owner, factory, ownerEmail, enabled: true);

        // A. Duplicate-unit order (2 missing units): partial reason (1 of 2) rejected 409 with ONLY the remaining unit in missingUnitIds; zero partial DB write; then both succeed.
        var dupOrder = await retail.StatusesAsync(
            await retail.CheckoutAsync(Checkout([StockLine(dupItem.Id, 2)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery)),
            OrderStatus.Confirmed, OrderStatus.Preparing);
        var dupUnitA = dupItem.Units[0].Id;
        var dupUnitB = dupItem.Units[1].Id;

        using var partialRes = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{dupOrder.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, dupOrder.RowVersion, [new MissingSerialExceptionInput(dupUnitA, "Bulk cable 1")]));
        Assert.Equal(HttpStatusCode.Conflict, partialRes.StatusCode);
        using (var doc = JsonDocument.Parse(await partialRes.Content.ReadAsStringAsync()))
        {
            Assert.Equal("SERIAL_REASON_REQUIRED", doc.RootElement.GetProperty("code").GetString());
            Assert.Equal([dupUnitB], doc.RootElement.GetProperty("missingUnitIds").EnumerateArray().Select(e => e.GetGuid()).ToList());
        }
        // Confirm unit A's reason was rolled back cleanly.
        var dupAfterFail = await retail.Orders.GetAdminOrderDetailAsync(dupOrder.Id, includeSerials: true);
        Assert.All(dupAfterFail.Units, u => Assert.Null(u.MissingSerialReason));

        using var bothOk = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{dupOrder.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, dupOrder.RowVersion,
                [new MissingSerialExceptionInput(dupUnitA, "Bulk cable 1"), new MissingSerialExceptionInput(dupUnitB, "Bulk cable 2")]));
        Assert.Equal(HttpStatusCode.OK, bothOk.StatusCode);

        // B. Delivery (shipping) order: Confirmed -> Preparing -> Shipped -> Delivered blocked 409 without reason, succeeds with reason.
        var shipOrder = await retail.CheckoutAsync(Checkout([StockLine(shipItem.Id, 1)], fulfillment: OrderFulfillment.Delivery));
        var shipConfirmed = await retail.OrderStatus.UpdateStatusAsync(shipOrder.Id,
            new OrderStatusRequest(OrderStatus.Confirmed, null, shipOrder.RowVersion), Actor, Reservation, TestInvoicePolicy);
        var shipPaid = await retail.Payments.AddPaymentAsync(shipConfirmed.Id,
            new OrderPaymentRequest(OrderPaymentMethod.Cash, shipConfirmed.UpfrontDue, "Upfront", shipConfirmed.RowVersion, cash.Id), Actor);
        var shipPrep = await retail.OrderStatus.UpdateStatusAsync(shipPaid.Id,
            new OrderStatusRequest(OrderStatus.Preparing, null, shipPaid.RowVersion), Actor, Reservation, TestInvoicePolicy);
        var shipped = await retail.OrderStatus.UpdateStatusAsync(shipPrep.Id,
            new OrderStatusRequest(OrderStatus.Shipped, null, shipPrep.RowVersion), Actor, Reservation, TestInvoicePolicy);

        using var shipBlocked = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{shipped.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, shipped.RowVersion));
        Assert.Equal(HttpStatusCode.Conflict, shipBlocked.StatusCode);
        using (var doc = JsonDocument.Parse(await shipBlocked.Content.ReadAsStringAsync()))
            Assert.Equal("SERIAL_REASON_REQUIRED", doc.RootElement.GetProperty("code").GetString());

        using var shipDelivered = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{shipped.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, shipped.RowVersion,
                [new MissingSerialExceptionInput(shipItem.Units[0].Id, "Accessory mouse has no printed serial")]));
        Assert.Equal(HttpStatusCode.OK, shipDelivered.StatusCode);

        // C. POS order: Sell(confirm: true) -> Preparing -> Delivered blocked 409 without reason, succeeds with reason.
        var posOrder = await retail.Pos.SellAsync(Sale([StockLine(posItem.Id, 1)], confirm: true,
            payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 1200m, cash.Id)]), PosUnlimited, Actor);
        var posPrep = await retail.OrderStatus.UpdateStatusAsync(posOrder.Id,
            new OrderStatusRequest(OrderStatus.Preparing, null, posOrder.RowVersion), Actor, Reservation, TestInvoicePolicy);

        using var posBlocked = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{posPrep.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, posPrep.RowVersion));
        Assert.Equal(HttpStatusCode.Conflict, posBlocked.StatusCode);
        using var posOk = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{posPrep.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, posPrep.RowVersion,
                [new MissingSerialExceptionInput(posItem.Units[0].Id, "Budget keyboard box has no serial")]));
        Assert.Equal(HttpStatusCode.OK, posOk.StatusCode);

        // D. Reserved build with missing internal RAM serial: blocked 409 on resRam unit, succeeds with reason.
        var resOrder = await retail.StatusesAsync(
            await retail.CheckoutAsync(Checkout([BuildLine(reservedBuild.Id)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery)),
            OrderStatus.Confirmed, OrderStatus.Preparing);
        using var resBlocked = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{resOrder.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, resOrder.RowVersion));
        Assert.Equal(HttpStatusCode.Conflict, resBlocked.StatusCode);
        using (var doc = JsonDocument.Parse(await resBlocked.Content.ReadAsStringAsync()))
            Assert.Equal([resRam.Units[0].Id], doc.RootElement.GetProperty("missingUnitIds").EnumerateArray().Select(e => e.GetGuid()).ToList());
        using var resOk = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{resOrder.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, resOrder.RowVersion,
                [new MissingSerialExceptionInput(resRam.Units[0].Id, "OEM RAM stick inside build has no sticker")]));
        Assert.Equal(HttpStatusCode.OK, resOk.StatusCode);

        // E. DisplayOnly build with missing internal RAM serial: blocked 409 on dispRam unit, succeeds with reason.
        var dispOrder = await retail.StatusesAsync(
            await retail.CheckoutAsync(Checkout([BuildLine(displayBuild.Id)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery)),
            OrderStatus.Confirmed, OrderStatus.Preparing);
        using var dispBlocked = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{dispOrder.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, dispOrder.RowVersion));
        Assert.Equal(HttpStatusCode.Conflict, dispBlocked.StatusCode);
        using (var doc = JsonDocument.Parse(await dispBlocked.Content.ReadAsStringAsync()))
            Assert.Equal([dispRam.Units[0].Id], doc.RootElement.GetProperty("missingUnitIds").EnumerateArray().Select(e => e.GetGuid()).ToList());
        using var dispOk = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/retail/orders/{dispOrder.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, dispOrder.RowVersion,
                [new MissingSerialExceptionInput(dispRam.Units[0].Id, "Display-only RAM has no serial")]));
        Assert.Equal(HttpStatusCode.OK, dispOk.StatusCode);
    }

    [Fact]
    public async Task P04_DEC_03_pos_preview_hasMissingSerials_covers_fifo_builds_split_privacy_and_allocation_drift()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);
        var categoryId = Guid.NewGuid();
        var cash = (await retail.Money.ListAsync()).First();

        // Stock item with 2 FIFO units: Unit 1 (older) HAS serial, Unit 2 (newer) MISSING serial.
        var fifoItem = await retail.ReceiveItemAsync(new ReceiptLine("FIFO SSD", "New", 1, 2000m, 3000m, CategoryId: categoryId, SerialNumber: "SN-FIFO-SECRET-01"));
        await retail.PublishAsync(fifoItem);
        clock.Advance(TimeSpan.FromMinutes(10));
        await retail.StockItems.RestockAsync(fifoItem.Id, new RestockRequest(1, 2100m, "Batch 2"), true, true);
        fifoItem = await retail.StockItems.GetAsync(fifoItem.Id, true, true);
        var fifoUnit1 = fifoItem.Units.Single(u => u.SerialNumber == "SN-FIFO-SECRET-01").Id;
        var fifoUnit2 = fifoItem.Units.Single(u => u.SerialNumber is null).Id;

        // Reserved build (FullOrSplit): Part 1 has serial, Part 2 missing serial.
        var partA = await retail.PublishedItemAsync("Split Part A", 1, 2000m, cost: 1500m);
        var partB = await retail.PublishedItemAsync("Split Part B", 1, 1000m, cost: 700m);
        await retail.StockItems.SetUnitSerialAsync(partA.Units[0].Id, new UnitSerialRequest("SN-PART-A-SECRET"), true, true);
        var splitBuild = await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Split Rig", [partA.Units[0].Id, partB.Units[0].Id]));
        splitBuild = await retail.Assemblies.UpdateAssemblyAsync(splitBuild.Id,
            new AssemblyUpdateRequest(splitBuild.Name, "تجميعة قابلة للتفكيك", "Split Rig", 2900m, splitBuild.RowVersion, SellMode: AssemblySellMode.FullOrSplit));
        splitBuild = await retail.Assemblies.SetAssemblyPublishedAsync(splitBuild.Id, true, splitBuild.RowVersion);

        // DisplayOnly build referencing 1 unit of fifoItem.
        var dispBuild = await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Display FIFO Rig", null));
        dispBuild = await retail.Assemblies.UpdateAssemblyAsync(dispBuild.Id,
            new AssemblyUpdateRequest(dispBuild.Name, "تجميعة عرض", "Display FIFO Rig", 3100m, dispBuild.RowVersion, StockMode: AssemblyStockMode.DisplayOnly));
        dispBuild = await retail.Parts.SetPlannedPartsAsync(dispBuild.Id,
            new AssemblyPlannedPartsRequest([new PlannedPartInput(null, fifoItem.ModelName, categoryId, null, 3000m, fifoItem.Id)], dispBuild.RowVersion));
        dispBuild = await retail.Assemblies.SetAssemblyPublishedAsync(dispBuild.Id, true, dispBuild.RowVersion);

        const string ownerEmail = "owner-pos@example.test";
        const string cashierEmail = "cashier-pos@example.test";
        const string invMgrEmail = "invmgr-pos@example.test";
        await AdminApiFactory.StaffAsync(database, ownerEmail, "System.StoreSettings", "Sales.ViewOrders", "Sales.ApproveOrder");
        await EmailCodeSignInTests.CreateAccountAsync(database, cashierEmail, verified: true, active: true, roleCode: "Cashier");
        await AdminApiFactory.StaffAsync(database, invMgrEmail, "Inventory.View", "Inventory.StockAdjust");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var owner = await AdminApiFactory.SignedInAsync(factory, ownerEmail);
        using var cashier = await AdminApiFactory.SignedInAsync(factory, cashierEmail);
        using var invMgr = await AdminApiFactory.SignedInAsync(factory, invMgrEmail);

        // 1. Cashier previews qty=1 of fifoItem -> picks oldest FIFO Unit 1 (has serial) -> hasMissingSerials == false; ZERO serial/cost leak; ZERO stock mutated.
        using var p1Res = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview",
            Sale([StockLine(fifoItem.Id, 1)], confirm: false));
        Assert.Equal(HttpStatusCode.OK, p1Res.StatusCode);
        var p1Raw = await p1Res.Content.ReadAsStringAsync();
        Assert.DoesNotContain("SN-FIFO-SECRET-01", p1Raw, StringComparison.OrdinalIgnoreCase);
        var p1 = JsonSerializer.Deserialize<PosPreview>(p1Raw, JsonOptions)!;
        Assert.False(p1.HasMissingSerials);
        Assert.Null(p1.CostTotal);
        Assert.Null(p1.Profit);
        Assert.Null(p1.PartnerShares);
        Assert.All(p1.Lines, l => Assert.Null(l.Cost));

        // 2. Cashier previews qty=2 (AND duplicate separate lines of qty=1 + qty=1) -> includes FIFO Unit 2 (no serial) -> hasMissingSerials == true!
        using var p2Res = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview",
            Sale([StockLine(fifoItem.Id, 2)], confirm: false));
        Assert.True((await p2Res.Content.ReadFromJsonAsync<PosPreview>(JsonOptions))!.HasMissingSerials);

        using var pDupRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview",
            Sale([StockLine(fifoItem.Id, 1), StockLine(fifoItem.Id, 1)], confirm: false));
        Assert.True((await pDupRes.Content.ReadFromJsonAsync<PosPreview>(JsonOptions))!.HasMissingSerials);

        // 3. DisplayOnly build alone picks Unit 1 -> false; DisplayOnly build + standalone fifoItem picks Unit 1 + Unit 2 -> true!
        using var pDispOnly = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview",
            Sale([BuildLine(dispBuild.Id)], confirm: false));
        Assert.False((await pDispOnly.Content.ReadFromJsonAsync<PosPreview>(JsonOptions))!.HasMissingSerials);

        using var pDispCombo = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview",
            Sale([BuildLine(dispBuild.Id), StockLine(fifoItem.Id, 1)], confirm: false));
        Assert.True((await pDispCombo.Content.ReadFromJsonAsync<PosPreview>(JsonOptions))!.HasMissingSerials);

        // 4. Reserved whole build -> true (Part B missing); Split sale selecting ONLY Part A -> false (Part B is returning, not sold)!
        using var pWholeBuild = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview",
            Sale([BuildLine(splitBuild.Id)], confirm: false));
        Assert.True((await pWholeBuild.Content.ReadFromJsonAsync<PosPreview>(JsonOptions))!.HasMissingSerials);

        using var pSplitOnlyA = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/preview",
            Sale([BuildLine(splitBuild.Id, parts: [new SplitPartRequest(partA.Units[0].Id, 2000m)])], confirm: false));
        var pSplitRaw = await pSplitOnlyA.Content.ReadAsStringAsync();
        Assert.DoesNotContain("SN-PART-A-SECRET", pSplitRaw, StringComparison.OrdinalIgnoreCase);
        var pSplit = JsonSerializer.Deserialize<PosPreview>(pSplitRaw, JsonOptions)!;
        Assert.False(pSplit.HasMissingSerials);
        Assert.Single(pSplit.ReturningToStock, r => r.UnitId == partB.Units[0].Id);

        // Verify ZERO stock was reserved/mutated and ZERO orders were created by all 7 previews above!
        await using (var db = database.CreateRetailContext())
        {
            Assert.Equal(2, await db.Units.AsNoTracking().CountAsync(u => u.StockItemId == fifoItem.Id && u.Status == UnitStatus.Available));
            Assert.Equal(0, await db.Orders.AsNoTracking().CountAsync());
        }

        // 5. Preview vs actual allocation drift (Direction 1):
        //    Preview says hasMissingSerials=false (expected Unit 1), then another order claims Unit 1 concurrently,
        //    then Cashier confirms POS sale -> gets Unit 2 (no serial) -> strict delivery STILL rejects 409 SERIAL_REASON_REQUIRED!
        await SetRequireSerialSettingAsync(owner, factory, ownerEmail, enabled: true);
        var competing = await retail.CheckoutAsync(Checkout([StockLine(fifoItem.Id, 1)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery));
        await retail.OrderStatus.UpdateStatusAsync(competing.Id,
            new OrderStatusRequest(OrderStatus.Confirmed, null, competing.RowVersion), Actor, Reservation, TestInvoicePolicy);

        using var posSellRes = await TestSignIn.PostJsonAsync(cashier, "/api/v1/admin/retail/pos/sales",
            Sale([StockLine(fifoItem.Id, 1)], confirm: true, payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 3000m, cash.Id)]));
        Assert.Equal(HttpStatusCode.OK, posSellRes.StatusCode);
        var posOrder = (await posSellRes.Content.ReadFromJsonAsync<OrderView>(JsonOptions))!;
        var posDetail = await cashier.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{posOrder.Id}", JsonOptions);
        Assert.Equal(fifoUnit2, Assert.Single(posDetail!.Units).UnitId);
        Assert.True(posDetail.SerialSummary!.HasMissingSerials);

        using var prepRes = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{posOrder.Id}/status",
            new OrderStatusRequest(OrderStatus.Preparing, null, posOrder.RowVersion));
        var posPrep = (await prepRes.Content.ReadFromJsonAsync<OrderView>(JsonOptions))!;

        using var strictReject = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{posPrep.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, posPrep.RowVersion));
        Assert.Equal(HttpStatusCode.Conflict, strictReject.StatusCode);
        using (var doc = JsonDocument.Parse(await strictReject.Content.ReadAsStringAsync()))
        {
            Assert.Equal("SERIAL_REASON_REQUIRED", doc.RootElement.GetProperty("code").GetString());
            Assert.Equal([fifoUnit2], doc.RootElement.GetProperty("missingUnitIds").EnumerateArray().Select(e => e.GetGuid()).ToList());
        }

        // Direction 2: Inventory manager fills serial on Unit 2 before delivery -> delivery now succeeds without reason!
        using var fillRes = await TestSignIn.SendJsonAsync(invMgr, HttpMethod.Put,
            $"/api/v1/admin/retail/units/{fifoUnit2}/serial", new UnitSerialRequest("SN-FIFO-FILLED-02"));
        Assert.Equal(HttpStatusCode.OK, fillRes.StatusCode);

        using var deliverAfterFill = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{posPrep.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, null, posPrep.RowVersion));
        Assert.Equal(HttpStatusCode.OK, deliverAfterFill.StatusCode);
    }

    [Fact]
    public async Task P04_QA_01_concurrent_delivery_and_serial_edit_are_linearizable_with_matching_invoice_and_warranty()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var retailFactory = new SimpleRetailFactory(database.ConnectionString);
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 12, 0, 0, TimeSpan.Zero));

        // Run 5 back-to-back races to catch any interleaving between SetUnitSerialAsync and UpdateStatusAsync(Delivered).
        for (var round = 0; round < 5; round++)
        {
            var item = await retail.ReceiveItemAsync(new ReceiptLine($"Race GPU {round}", "New", 1, 8000m, 11000m, WarrantyLabel: "1 Year", WarrantyMonths: 12));
            await retail.PublishAsync(item);
            item = await retail.StockItems.GetAsync(item.Id, true, true);
            var unitId = Assert.Single(item.Units).Id;

            var order = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery));
            var prep = await retail.StatusesAsync(order, OrderStatus.Confirmed, OrderStatus.Preparing);
            var expectedSerial = $"SN-RACE-{round:D2}";

            var startGate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            var deliverTask = Task.Run(async () =>
            {
                await startGate.Task;
                return await retail.OrderStatus.UpdateStatusAsync(prep.Id,
                    new OrderStatusRequest(OrderStatus.Delivered, null, prep.RowVersion), Actor, Reservation, TestInvoicePolicy);
            });
            var editTask = Task.Run(async () =>
            {
                await startGate.Task;
                try
                {
                    await retail.StockItems.SetUnitSerialAsync(unitId, new UnitSerialRequest(expectedSerial), true, true);
                    return true;
                }
                catch (RetailException ex) when (ex.StatusCode == 409)
                {
                    return false;
                }
            });
            startGate.SetResult();

            var delivered = await deliverTask;
            var editSucceeded = await editTask;
            Assert.Equal(OrderStatus.Delivered, delivered.Status);

            var invoice = await new InvoiceService(retailFactory, clock).GetForOrderAsync(delivered.Id);
            var invoiceSerial = Assert.Single(Assert.Single(invoice.Lines).Parts).SerialNumber;
            await using var db = database.CreateRetailContext();
            var unitSerial = (await db.Units.AsNoTracking().SingleAsync(u => u.Id == unitId)).SerialNumber;
            var warrantySerial = (await db.Warranties.AsNoTracking().SingleAsync(w => w.OrderId == delivered.Id)).SerialNumber;

            // Strict linearizability invariant:
            // - If edit won BEFORE delivery, unit, invoice snapshot, and warranty ALL have expectedSerial.
            // - If delivery won BEFORE edit, edit returned 409 (false) and unit, invoice snapshot, and warranty are ALL null.
            if (editSucceeded)
            {
                Assert.Equal(expectedSerial, unitSerial);
                Assert.Equal(expectedSerial, invoiceSerial);
                Assert.Equal(expectedSerial, warrantySerial);
            }
            else
            {
                Assert.Null(unitSerial);
                Assert.Null(invoiceSerial);
                Assert.Null(warrantySerial);
            }
        }
    }

    [Fact]
    public async Task P04_QA_02_pre_delivery_serial_edit_works_after_return_and_resale_to_an_earlier_created_order()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);
        var cash = (await retail.Money.ListAsync()).First();

        var gpu = await retail.PublishedItemAsync("Resold GPU", 1, 15000m, cost: 12000m);
        var unitId = Assert.Single(gpu.Units).Id;
        await retail.StockItems.SetUnitSerialAsync(unitId, new UnitSerialRequest("SN-FIRST-SALE"), true, true);

        // 1. Order A is created EARLIER (10:00) and stays New (unconfirmed).
        var orderA = await retail.CheckoutAsync(Checkout([StockLine(gpu.Id, 1)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery));

        // 2. Order B is created LATER (10:05) via POS, confirmed, delivered, paid, and returned -> unit returns to Available.
        clock.Advance(TimeSpan.FromMinutes(5));
        var orderB = await retail.Pos.SellAsync(Sale([StockLine(gpu.Id, 1)], confirm: true,
            payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 15000m, cash.Id)]), PosUnlimited, Actor);
        var orderBPrep = await retail.OrderStatus.UpdateStatusAsync(orderB.Id,
            new OrderStatusRequest(OrderStatus.Preparing, null, orderB.RowVersion), Actor, Reservation, TestInvoicePolicy);
        var orderBDeliv = await retail.OrderStatus.UpdateStatusAsync(orderBPrep.Id,
            new OrderStatusRequest(OrderStatus.Delivered, null, orderBPrep.RowVersion), Actor, Reservation, TestInvoicePolicy);
        var orderBUnit = Assert.Single((await retail.Orders.GetAdminOrderDetailAsync(orderBDeliv.Id, includeSerials: true)).Units);
        var ret = await retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(orderBDeliv.Id, orderBUnit.OrderItemId, unitId, orderBUnit.MaxRefund, "Returned sealed"), Actor);
        await retail.Returns.InspectReturnAsync(ret.Id, new ReturnInspectRequest("New", "Clean", ret.RowVersion, cash.Id), Actor);

        // 3. Now at 10:15, earlier-created Order A is confirmed and claims the returned unit!
        clock.Advance(TimeSpan.FromMinutes(10));
        var orderAConfirmed = await retail.OrderStatus.UpdateStatusAsync(orderA.Id,
            new OrderStatusRequest(OrderStatus.Confirmed, null, orderA.RowVersion), Actor, Reservation, TestInvoicePolicy);

        // Admin detail says serialEditable = true AND SetUnitSerialAsync MUST allow editing for Order A (no false 409 from Order B!).
        var detailA = await retail.Orders.GetAdminOrderDetailAsync(orderAConfirmed.Id, includeSerials: true, canEditSerials: true);
        Assert.True(Assert.Single(detailA.Units).SerialEditable);

        var updated = await retail.StockItems.SetUnitSerialAsync(unitId, new UnitSerialRequest("SN-SECOND-SALE"), true, true);
        Assert.Equal("SN-SECOND-SALE", updated.SerialNumber);

        // Deliver Order A -> Order A invoice gets SN-SECOND-SALE, Order B invoice STILL preserves SN-FIRST-SALE, and further edits are blocked 409!
        var orderAPrep = await retail.OrderStatus.UpdateStatusAsync(orderAConfirmed.Id,
            new OrderStatusRequest(OrderStatus.Preparing, null, orderAConfirmed.RowVersion), Actor, Reservation, TestInvoicePolicy);
        var orderADeliv = await retail.OrderStatus.UpdateStatusAsync(orderAPrep.Id,
            new OrderStatusRequest(OrderStatus.Delivered, null, orderAPrep.RowVersion), Actor, Reservation, TestInvoicePolicy);

        var invoices = new InvoiceService(new SimpleRetailFactory(database.ConnectionString), clock);
        Assert.Equal("SN-FIRST-SALE", Assert.Single(Assert.Single((await invoices.GetForOrderAsync(orderBDeliv.Id)).Lines).Parts).SerialNumber);
        Assert.Equal("SN-SECOND-SALE", Assert.Single(Assert.Single((await invoices.GetForOrderAsync(orderADeliv.Id)).Lines).Parts).SerialNumber);

        var blocked = await Assert.ThrowsAsync<RetailException>(() =>
            retail.StockItems.SetUnitSerialAsync(unitId, new UnitSerialRequest("SN-AFTER-DELIV"), true, true));
        Assert.Equal(409, blocked.StatusCode);
    }

    [Fact]
    public async Task P04_QA_03_and_04_display_only_quote_lists_planned_parts_and_fifo_and_detail_unit_order_are_deterministic()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);
        var retailFactory = new SimpleRetailFactory(database.ConnectionString);
        var categoryId = Guid.NewGuid();

        // Two items received in same batch (identical ReceivedAtUtc across units) to verify deterministic (ReceivedAtUtc, Id) tie-breaking even after MVCC updates.
        var part1Item = await retail.ReceiveItemAsync(new ReceiptLine("Alpha Board", "New", 2, 3000m, 4000m, CategoryId: categoryId));
        await retail.PublishAsync(part1Item);
        var part1 = await retail.StockItems.GetAsync(part1Item.Id, true, true);

        var part2Item = await retail.ReceiveItemAsync(new ReceiptLine("Beta CPU", "New", 1, 5000m, 6500m, CategoryId: categoryId));
        await retail.PublishAsync(part2Item);
        var part2 = await retail.StockItems.GetAsync(part2Item.Id, true, true);

        // Mutate the lowest-ID unit of part1 via SetUnitSerialAsync (creates a new PostgreSQL heap tuple at the end of the page!).
        var orderedPart1Ids = part1.Units.Select(u => u.Id).OrderBy(id => id).ToList();
        await retail.StockItems.SetUnitSerialAsync(orderedPart1Ids[0], new UnitSerialRequest("SN-FIRST-BY-ID"), true, true);

        // P04-QA-04: Both PosPreview and OrderStockAllocator deterministically pick orderedPart1Ids[0] (has serial) despite MVCC tuple movement!
        var preview = await retail.Pos.PreviewAsync(Sale([StockLine(part1.Id, 1)], confirm: false), PosUnlimited, includeCosts: false);
        Assert.False(preview.HasMissingSerials);

        var order = await retail.CheckoutAsync(Checkout([StockLine(part1.Id, 1)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery));
        var confirmed = await retail.OrderStatus.UpdateStatusAsync(order.Id,
            new OrderStatusRequest(OrderStatus.Confirmed, null, order.RowVersion), Actor, Reservation, TestInvoicePolicy);
        var claimedUnit = Assert.Single((await retail.Orders.GetAdminOrderDetailAsync(confirmed.Id, includeSerials: true)).Units);
        Assert.Equal(orderedPart1Ids[0], claimedUnit.UnitId);

        // P04-QA-03: DisplayOnly build quote returns all PlannedParts with codes, names, conditions, and prices (never empty []).
        var build = await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Quote Display Rig", null));
        build = await retail.Assemblies.UpdateAssemblyAsync(build.Id,
            new AssemblyUpdateRequest(build.Name, "تجميعة عرض سعر", "Quote Display Rig", 10200m, build.RowVersion, StockMode: AssemblyStockMode.DisplayOnly));
        build = await retail.Parts.SetPlannedPartsAsync(build.Id, new AssemblyPlannedPartsRequest([
            new PlannedPartInput(null, part2.ModelName, categoryId, null, 6300m, part2.Id),
            new PlannedPartInput(null, part1.ModelName, categoryId, null, 3900m, part1.Id)
        ], build.RowVersion));
        build = await retail.Assemblies.SetAssemblyPublishedAsync(build.Id, true, build.RowVersion);

        var quote = await new QuoteService(retailFactory, clock).QuoteAsync(new QuoteRequest([BuildLine(build.Id)]), null);
        var quoteLine = Assert.Single(quote.Lines);
        Assert.Equal(2, quoteLine.Parts.Count);
        Assert.Equal(new[] { part1.Code, part2.Code }.OrderBy(c => c, StringComparer.Ordinal).ToArray(),
            quoteLine.Parts.Select(p => p.Code).ToArray());
        Assert.Contains(quoteLine.Parts, p => p.Code == part1.Code && p.Price == 3900m && p.Condition == StockCondition.New);
        Assert.Contains(quoteLine.Parts, p => p.Code == part2.Code && p.Price == 6300m && p.Condition == StockCondition.New);

        // P04-QA-04: AdminOrderDetailView.units for a build order are sorted deterministically by (orderItemId, stockItemCode, componentId).
        var buildOrder = await retail.CheckoutAsync(Checkout([BuildLine(build.Id)], fulfillment: OrderFulfillment.Pickup, payment: OrderPaymentMethod.CashOnDelivery));
        var buildConfirmed = await retail.OrderStatus.UpdateStatusAsync(buildOrder.Id,
            new OrderStatusRequest(OrderStatus.Confirmed, null, buildOrder.RowVersion), Actor, Reservation, TestInvoicePolicy);
        var buildDetail = await retail.Orders.GetAdminOrderDetailAsync(buildConfirmed.Id, includeSerials: true);
        Assert.Equal(new[] { part1.Code, part2.Code }.OrderBy(c => c, StringComparer.Ordinal).ToArray(),
            buildDetail.Units.Select(u => u.StockItemCode).ToArray());
    }
}
