using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;
using static HardwareStore.Api.Tests.RetailReceipts;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 04 shared priority with Codex (A10): unit serial readiness, cashier privacy without cost/serial leaks,
/// pre-delivery serial editing, per-unit missing-serial reasons at delivery, issuance-time serial snapshots on
/// invoices (including builds, repeated units, returns/resale, and legacy pre-M81 invoices), and M80 -> M81 upgrade.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase04SerialsAndInvoiceSnapshotTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly Guid Actor = Guid.NewGuid();
    private static readonly InvoicePolicy TestInvoicePolicy = new("INV", "Test Seller", BusinessZone);

    [Fact]
    public async Task Migration_M80_to_M81_upgrades_cleanly_preserves_legacy_delivered_invoices_and_has_no_pending_model_changes()
    {
        var dbName = $"p04_m81_{Guid.NewGuid():N}";
        var adminBuilder = new NpgsqlConnectionStringBuilder(fixture.ConnectionString) { Database = "postgres" };
        await using (var conn = new NpgsqlConnection(adminBuilder.ConnectionString))
        {
            await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand($"CREATE DATABASE \"{dbName}\"", conn);
            await cmd.ExecuteNonQueryAsync();
        }

        var connString = new NpgsqlConnectionStringBuilder(fixture.ConnectionString) { Database = dbName }.ConnectionString;
        var options = new DbContextOptionsBuilder<RetailDbContext>().UseNpgsql(connString).Options;

        var legacyOrderId = Guid.NewGuid();
        var legacyInvoiceToken = "legacytoken1234567890abcdef";
        var now = new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero);

        // 1. Migrate up to M80 (pre-snapshot schema) and insert a legacy delivered order with 2 units:
        //    unit 1 has a warranty record carrying its issuance serial (while current InventoryUnit serial changed later),
        //    unit 2 has no warranty and no serial.
        await using (var db = new RetailDbContext(options))
        {
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync("20261219120001_M80_CommissionHardeningAndPhase03Indexes");

            var itemId = Guid.NewGuid();
            var unit1Id = Guid.NewGuid();
            var unit2Id = Guid.NewGuid();
            var lineId = Guid.NewGuid();
            var comp1Id = Guid.NewGuid();
            var comp2Id = Guid.NewGuid();
            var invoiceId = Guid.NewGuid();
            var warrantyId = Guid.NewGuid();

            await db.Database.ExecuteSqlRawAsync("""
                INSERT INTO stock_items (id, code, slug, condition, model_name, model_key, price, has_box, is_hidden, specs, photos, excluded_from_stock_value, created_at_utc, updated_at_utc, row_version)
                VALUES ({0}, 'MA-9001', 'legacy-gpu-ma-9001', 'New', 'Legacy GPU', 'legacy gpu', 5000, true, false, '{{}}'::jsonb, '[]'::jsonb, false, {1}, {1}, 0);

                INSERT INTO inventory_units (id, stock_item_id, name, condition, serial_number, acquisition_cost, status, excluded_from_stock_value, received_at_utc, created_at_utc, row_version)
                VALUES ({2}, {0}, 'Legacy GPU', 'New', 'SN-MUTATED-LATER', 3500, 'Sold', false, {1}, {1}, 0),
                       ({3}, {0}, 'Legacy GPU', 'New', NULL, 3500, 'Sold', false, {1}, {1}, 0);

                INSERT INTO store_orders (id, reference, tracking_token, channel, customer_name, phone_number, phone_has_whatsapp, fulfillment_method, status, payment_status, payment_method, payment_required, subtotal, delivery_fee, total, upfront_amount, deposit_amount, paid_amount, refunded_amount, coupon_discount, is_blacklisted, reservation_auto_release, created_at_utc, updated_at_utc, row_version)
                VALUES ({4}, 'ORD-LEGACY-01', 'trklegacy01', 'Store', 'Legacy Customer', '01011112222', false, 'Pickup', 'Delivered', 'Paid', 'Cash', true, 10000, 0, 10000, 0, 0, 10000, 0, 0, false, false, {1}, {1}, 1);

                INSERT INTO order_items (id, order_id, stock_item_id, name, code, quantity, unit_price, unit_cost_snapshot, line_total, discount_amount, direct_expense_amount, net_profit)
                VALUES ({5}, {4}, {0}, 'Legacy GPU', 'MA-9001', 2, 5000, 3500, 10000, 0, 0, 3000);

                INSERT INTO order_item_components (id, order_item_id, unit_id, allocation_percent, revenue_amount, discount_amount, direct_expense_amount, cost_amount, net_profit)
                VALUES ({6}, {5}, {2}, 50, 5000, 0, 0, 3500, 1500),
                       ({7}, {5}, {3}, 50, 5000, 0, 0, 3500, 1500);

                INSERT INTO invoices (id, order_id, year, sequence, number, access_token, seller_name, issued_at_utc, created_at_utc)
                VALUES ({8}, {4}, 2026, 1, 'INV-LEGACY-01', {9}, 'Legacy Seller', {1}, {1});

                INSERT INTO warranties (id, code, unit_id, order_id, order_item_id, stock_item_id, name, condition, serial_number, phone_number, label, months, starts_at_utc, ends_at_utc, created_at_utc, row_version)
                VALUES ({10}, 'WRN-LEG-01', {2}, {4}, {5}, {0}, 'Legacy GPU', 'New', 'SN-WARRANTY-ISSUED', '01011112222', '1 Year', 12, {1}, {11}, {1}, 0);
                """,
                itemId, now, unit1Id, unit2Id, legacyOrderId, lineId, comp1Id, comp2Id, invoiceId, legacyInvoiceToken, warrantyId, now.AddYears(1));
        }

        // 2. Upgrade to latest (M81) and assert model is 100% synced (no pending model changes).
        await using (var db = new RetailDbContext(options))
        {
            await db.Database.MigrateAsync();
            Assert.False(db.Database.HasPendingModelChanges());

            var applied = (await db.Database.GetAppliedMigrationsAsync()).ToList();
            Assert.Contains("20261219150001_M81_OrderComponentSerialSnapshots", applied);
        }

        // 3. Legacy invoice reading falls back to WarrantyRecord serial (SN-WARRANTY-ISSUED) and returns null for unit 2 (never fabricates).
        var factory = new TestRetailDbContextFactory(options);
        var invoices = new InvoiceService(factory, new MutableTimeProvider(now));
        var legacyInvoice = await invoices.GetByTokenAsync(legacyInvoiceToken);

        var line = Assert.Single(legacyInvoice.Lines);
        Assert.Equal(2, line.Parts.Count);
        Assert.Contains(line.Parts, p => p.SerialNumber == "SN-WARRANTY-ISSUED" && p.SerialState == UnitSerialState.Present);
        Assert.Contains(line.Parts, p => p.SerialNumber is null && p.SerialState == UnitSerialState.Missing);
    }

    [Fact]
    public async Task Cashier_sees_redacted_vs_missing_serial_states_and_summary_without_leaking_serials_or_costs()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var gpu = await retail.PublishedItemAsync("Cashier Serial GPU", 1, 15000m, cost: 11500m);
        var cable = await retail.PublishedItemAsync("DisplayPort Cable", 1, 350m, cost: 120m);
        var gpuUnitId = Assert.Single(gpu.Units).Id;
        var cableUnitId = Assert.Single(cable.Units).Id;

        await retail.StockItems.SetUnitSerialAsync(gpuUnitId, new UnitSerialRequest("SN-GPU-SECRET-001"), true, true);
        // Cable intentionally has no serial number.

        var pickup = await retail.CheckoutAsync(Checkout(
            [StockLine(gpu.Id, 1), StockLine(cable.Id, 1)],
            fulfillment: OrderFulfillment.Pickup,
            payment: OrderPaymentMethod.CashOnDelivery));
        var preparing = await retail.StatusesAsync(pickup, OrderStatus.Confirmed, OrderStatus.Preparing);

        var cashierId = await EmailCodeSignInTests.CreateAccountAsync(database, "cashier-serials@example.test", verified: true, active: true, roleCode: "Cashier");
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var cashier = await AdminApiFactory.SignedInAsync(factory, "cashier-serials@example.test");

        // 1. Pre-delivery detail as Cashier: sees Redacted vs Missing accurately, ZERO serial strings, ZERO costs.
        var detailJson = await cashier.GetStringAsync($"/api/v1/admin/retail/orders/{preparing.Id}");
        Assert.DoesNotContain("SN-GPU-SECRET-001", detailJson, StringComparison.OrdinalIgnoreCase);

        var detail = JsonSerializer.Deserialize<AdminOrderDetailView>(detailJson, JsonOptions)!;
        Assert.NotNull(detail.SerialSummary);
        Assert.Equal(2, detail.SerialSummary!.TotalUnits);
        Assert.Equal(1, detail.SerialSummary.WithSerialCount);
        Assert.Equal(1, detail.SerialSummary.MissingSerialCount);
        Assert.Equal(0, detail.SerialSummary.DocumentedMissingCount);
        Assert.Equal(1, detail.SerialSummary.UndocumentedMissingCount);
        Assert.True(detail.SerialSummary.HasMissingSerials);

        var gpuView = Assert.Single(detail.Units, u => u.UnitId == gpuUnitId);
        Assert.Null(gpuView.SerialNumber);
        Assert.Equal(UnitSerialState.Redacted, gpuView.SerialState);
        Assert.True(gpuView.HasSerial);
        Assert.False(gpuView.SerialEditable);

        var cableView = Assert.Single(detail.Units, u => u.UnitId == cableUnitId);
        Assert.Null(cableView.SerialNumber);
        Assert.Equal(UnitSerialState.Missing, cableView.SerialState);
        Assert.False(cableView.HasSerial);
        Assert.False(cableView.SerialEditable);

        // Cashier still cannot see costs on /units.
        var units = await cashier.GetFromJsonAsync<List<UnitView>>("/api/v1/admin/retail/units");
        Assert.All(units!, u => Assert.Null(u.AcquisitionCost));

        // 2. Cashier delivers pickup order with per-unit missing-serial reason.
        const string internalReason = "INTERNAL-ONLY: OEM bulk cable ships without manufacturer serial";
        using var deliverRes = await TestSignIn.PostJsonAsync(cashier, $"/api/v1/admin/retail/orders/{preparing.Id}/status",
            new OrderStatusRequest(OrderStatus.Delivered, "Handed over at counter", preparing.RowVersion,
                [new MissingSerialExceptionInput(cableUnitId, internalReason)]));
        Assert.Equal(HttpStatusCode.OK, deliverRes.StatusCode);

        // 3. Re-read order detail as Cashier: documented reason + actor + timestamp saved; GPU still Redacted.
        var afterDetail = await cashier.GetFromJsonAsync<AdminOrderDetailView>($"/api/v1/admin/retail/orders/{preparing.Id}");
        Assert.NotNull(afterDetail?.SerialSummary);
        Assert.Equal(1, afterDetail!.SerialSummary!.DocumentedMissingCount);
        Assert.Equal(0, afterDetail.SerialSummary.UndocumentedMissingCount);

        var cableAfter = Assert.Single(afterDetail.Units, u => u.UnitId == cableUnitId);
        Assert.Equal(internalReason, cableAfter.MissingSerialReason);
        Assert.Equal(cashierId, cableAfter.MissingSerialRecordedByUserAccountId);
        Assert.NotNull(cableAfter.MissingSerialRecordedAtUtc);

        // 4. Admin invoice view as Cashier redacts GPU serial (SerialState = Redacted) and marks cable Missing.
        var adminInvRes = await cashier.GetAsync($"/api/v1/admin/retail/orders/{preparing.Id}/invoice");
        Assert.Equal(HttpStatusCode.OK, adminInvRes.StatusCode);
        var adminInvRaw = await adminInvRes.Content.ReadAsStringAsync();
        Assert.DoesNotContain("SN-GPU-SECRET-001", adminInvRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(internalReason, adminInvRaw, StringComparison.OrdinalIgnoreCase);
        var adminDoc = JsonSerializer.Deserialize<InvoiceDocument>(adminInvRaw, JsonOptions)!;
        Assert.Equal("", adminDoc.Invoice.AccessToken); // Cashier without Inventory.ViewSerials cannot bypass redaction via public token.
        var allAdminParts = adminDoc.Invoice.Lines.SelectMany(l => l.Parts).ToList();
        Assert.Contains(allAdminParts, p => p.Code == gpu.Code && p.SerialNumber is null && p.SerialState == UnitSerialState.Redacted);
        Assert.Contains(allAdminParts, p => p.Code == cable.Code && p.SerialNumber is null && p.SerialState == UnitSerialState.Missing);

        // 5. Public invoice (/api/v1/invoices/{token}) shows GPU serial to customer, null for cable, and NEVER exposes internal reason.
        string publicToken;
        await using (var db = database.CreateRetailContext())
            publicToken = await db.Invoices.AsNoTracking().Where(i => i.OrderId == preparing.Id).Select(i => i.AccessToken).SingleAsync();

        using var anon = factory.CreateClient();
        var publicInvRaw = await anon.GetStringAsync($"/api/v1/invoices/{publicToken}");
        Assert.Contains("SN-GPU-SECRET-001", publicInvRaw, StringComparison.Ordinal);
        Assert.DoesNotContain(internalReason, publicInvRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("missingSerialReason", publicInvRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(cashierId.ToString(), publicInvRaw, StringComparison.OrdinalIgnoreCase);

        var publicDoc = JsonSerializer.Deserialize<InvoiceDocument>(publicInvRaw, JsonOptions)!;
        var allPublicParts = publicDoc.Invoice.Lines.SelectMany(l => l.Parts).ToList();
        Assert.Contains(allPublicParts, p => p.Code == gpu.Code && p.SerialNumber == "SN-GPU-SECRET-001" && p.SerialState == UnitSerialState.Present);
        Assert.Contains(allPublicParts, p => p.Code == cable.Code && p.SerialNumber is null && p.SerialState == UnitSerialState.Missing);
    }

    [Fact]
    public async Task Pre_delivery_serial_edit_succeeds_for_reserved_order_and_locks_after_delivery_or_invoice()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var item = await retail.PublishedItemAsync("Pre-Delivery SSD", 2, 2400m, cost: 1800m);
        var unit1 = item.Units[0].Id;
        var unit2 = item.Units[1].Id;
        await retail.StockItems.SetUnitSerialAsync(unit2, new UnitSerialRequest("SN-EXISTING-UNIT-2"), true, true);

        var order = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], fulfillment: OrderFulfillment.Delivery));
        var confirmed = await retail.OrderStatus.UpdateStatusAsync(order.Id,
            new OrderStatusRequest(OrderStatus.Confirmed, null, order.RowVersion), Actor, Reservation, TestInvoicePolicy);

        // Before delivery: SerialEditable = true for staff with StockAdjust, false without.
        var detailEditable = await retail.Orders.GetAdminOrderDetailAsync(confirmed.Id, includeSerials: true, canEditSerials: true);
        var reservedUnitId = Assert.Single(detailEditable.Units).UnitId;
        Assert.True(Assert.Single(detailEditable.Units).SerialEditable);
        var detailReadOnly = await retail.Orders.GetAdminOrderDetailAsync(confirmed.Id, includeSerials: true, canEditSerials: false);
        Assert.False(Assert.Single(detailReadOnly.Units).SerialEditable);

        // Rejects control chars (400) and duplicate serial (409).
        var badCharEx = await Assert.ThrowsAsync<RetailException>(() => retail.StockItems.SetUnitSerialAsync(reservedUnitId, new UnitSerialRequest("SN-BAD\u0007"), true, true));
        Assert.Equal(400, badCharEx.StatusCode);
        var dupEx = await Assert.ThrowsAsync<RetailException>(() => retail.StockItems.SetUnitSerialAsync(reservedUnitId, new UnitSerialRequest("SN-EXISTING-UNIT-2"), true, true));
        Assert.Equal(409, dupEx.StatusCode);

        // Editing serial on Confirmed, Preparing, and Shipped reserved order succeeds.
        var edited1 = await retail.StockItems.SetUnitSerialAsync(reservedUnitId, new UnitSerialRequest("SN-CONFIRMED-01"), true, true);
        Assert.Equal("SN-CONFIRMED-01", edited1.SerialNumber);

        // Collect upfront payment so delivery order can proceed to Preparing -> Shipped.
        var cash = (await retail.Money.ListAsync()).First();
        var paidUpfront = await retail.Payments.AddPaymentAsync(confirmed.Id,
            new OrderPaymentRequest(OrderPaymentMethod.Cash, confirmed.UpfrontDue, "Upfront", confirmed.RowVersion, cash.Id), Actor);
        var preparing = await retail.OrderStatus.UpdateStatusAsync(paidUpfront.Id,
            new OrderStatusRequest(OrderStatus.Preparing, null, paidUpfront.RowVersion), Actor, Reservation, TestInvoicePolicy);
        var shipped = await retail.OrderStatus.UpdateStatusAsync(preparing.Id,
            new OrderStatusRequest(OrderStatus.Shipped, null, preparing.RowVersion), Actor, Reservation, TestInvoicePolicy);

        var edited2 = await retail.StockItems.SetUnitSerialAsync(reservedUnitId, new UnitSerialRequest("SN-SHIPPED-FINAL"), true, true);
        Assert.Equal("SN-SHIPPED-FINAL", edited2.SerialNumber);

        // Deliver order (issues invoice & freezes serial snapshot).
        var delivered = await retail.OrderStatus.UpdateStatusAsync(shipped.Id,
            new OrderStatusRequest(OrderStatus.Delivered, null, shipped.RowVersion), Actor, Reservation, TestInvoicePolicy);

        // After delivery: SerialEditable becomes false and SetUnitSerialAsync is blocked with 409.
        var afterDetail = await retail.Orders.GetAdminOrderDetailAsync(delivered.Id, includeSerials: true, canEditSerials: true);
        var afterUnit = Assert.Single(afterDetail.Units);
        Assert.False(afterUnit.SerialEditable);
        Assert.Equal("SN-SHIPPED-FINAL", afterUnit.SerialNumber);
        Assert.Equal(UnitSerialState.Present, afterUnit.SerialState);

        var postDelivEx = await Assert.ThrowsAsync<RetailException>(() => retail.StockItems.SetUnitSerialAsync(reservedUnitId, new UnitSerialRequest("SN-TOO-LATE"), true, true));
        Assert.Equal(409, postDelivEx.StatusCode);
    }

    [Fact]
    public async Task Delivery_missing_serial_reasons_validation_and_backwards_compatibility()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var item = await retail.PublishedItemAsync("Validation Fan", 2, 400m, cost: 200m);
        await retail.StockItems.SetUnitSerialAsync(item.Units[0].Id, new UnitSerialRequest("SN-FAN-01"), true, true);

        var order = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 2)], fulfillment: OrderFulfillment.Pickup));
        var confirmed = await retail.OrderStatus.UpdateStatusAsync(order.Id,
            new OrderStatusRequest(OrderStatus.Confirmed, null, order.RowVersion), Actor, Reservation, TestInvoicePolicy);

        var units = (await retail.Orders.GetAdminOrderDetailAsync(confirmed.Id, includeSerials: true)).Units;
        var withSerial = units.Single(u => u.HasSerial);
        var withoutSerial = units.Single(u => !u.HasSerial);

        // 1. Non-Delivered transition with missingSerialReasons -> 400.
        var nonDelivEx = await Assert.ThrowsAsync<RetailException>(() => retail.OrderStatus.UpdateStatusAsync(confirmed.Id,
            new OrderStatusRequest(OrderStatus.Preparing, null, confirmed.RowVersion, [new MissingSerialExceptionInput(withoutSerial.UnitId, "Bulk pack")]),
            Actor, Reservation, TestInvoicePolicy));
        Assert.Equal(400, nonDelivEx.StatusCode);

        var preparing = await retail.OrderStatus.UpdateStatusAsync(confirmed.Id,
            new OrderStatusRequest(OrderStatus.Preparing, null, confirmed.RowVersion), Actor, Reservation, TestInvoicePolicy);

        // 2. Unit not belonging to this order -> 400.
        var foreignEx = await Assert.ThrowsAsync<RetailException>(() => retail.OrderStatus.UpdateStatusAsync(preparing.Id,
            new OrderStatusRequest(OrderStatus.Delivered, null, preparing.RowVersion, [new MissingSerialExceptionInput(Guid.NewGuid(), "Outside")]),
            Actor, Reservation, TestInvoicePolicy));
        Assert.Equal(400, foreignEx.StatusCode);

        // 3. Duplicate unitId -> 400.
        var dupEx = await Assert.ThrowsAsync<RetailException>(() => retail.OrderStatus.UpdateStatusAsync(preparing.Id,
            new OrderStatusRequest(OrderStatus.Delivered, null, preparing.RowVersion,
                [new MissingSerialExceptionInput(withoutSerial.UnitId, "Reason 1"), new MissingSerialExceptionInput(withoutSerial.UnitId, "Reason 2")]),
            Actor, Reservation, TestInvoicePolicy));
        Assert.Equal(400, dupEx.StatusCode);

        // 4. Blank reason -> 400; >500 chars -> 400.
        var blankEx = await Assert.ThrowsAsync<RetailException>(() => retail.OrderStatus.UpdateStatusAsync(preparing.Id,
            new OrderStatusRequest(OrderStatus.Delivered, null, preparing.RowVersion, [new MissingSerialExceptionInput(withoutSerial.UnitId, "   ")]),
            Actor, Reservation, TestInvoicePolicy));
        Assert.Equal(400, blankEx.StatusCode);

        var longEx = await Assert.ThrowsAsync<RetailException>(() => retail.OrderStatus.UpdateStatusAsync(preparing.Id,
            new OrderStatusRequest(OrderStatus.Delivered, null, preparing.RowVersion, [new MissingSerialExceptionInput(withoutSerial.UnitId, new string('x', 501))]),
            Actor, Reservation, TestInvoicePolicy));
        Assert.Equal(400, longEx.StatusCode);

        // 5. Unit that already has a serial -> 409.
        var alreadyHasEx = await Assert.ThrowsAsync<RetailException>(() => retail.OrderStatus.UpdateStatusAsync(preparing.Id,
            new OrderStatusRequest(OrderStatus.Delivered, null, preparing.RowVersion, [new MissingSerialExceptionInput(withSerial.UnitId, "Should fail")]),
            Actor, Reservation, TestInvoicePolicy));
        Assert.Equal(409, alreadyHasEx.StatusCode);

        // 6. Backwards-compatible delivery with MissingSerialReasons omitted succeeds cleanly and captures snapshot timestamp.
        var delivered = await retail.OrderStatus.UpdateStatusAsync(preparing.Id,
            new OrderStatusRequest(OrderStatus.Delivered, "Legacy client delivery", preparing.RowVersion),
            Actor, Reservation, TestInvoicePolicy);
        Assert.Equal(OrderStatus.Delivered, delivered.Status);

        var finalDetail = await retail.Orders.GetAdminOrderDetailAsync(delivered.Id, includeSerials: true);
        Assert.Equal(1, finalDetail.SerialSummary!.WithSerialCount);
        Assert.Equal(1, finalDetail.SerialSummary.MissingSerialCount);
        Assert.Equal(0, finalDetail.SerialSummary.DocumentedMissingCount);
        Assert.Equal(1, finalDetail.SerialSummary.UndocumentedMissingCount);
    }

    [Fact]
    public async Task Invoice_serial_snapshot_survives_return_serial_edit_and_resale_and_lists_builds_and_repeated_parts()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 12, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);

        // Build containing 2 identical RAM sticks + 1 GPU.
        var ram = await retail.PublishedItemAsync("16GB DDR4 3200", 2, 1800m, cost: 1300m);
        var gpu = await retail.PublishedItemAsync("RTX 4070", 1, 28000m, cost: 24000m);
        var cable = await retail.PublishedItemAsync("HDMI 2.1 Cable", 3, 250m, cost: 90m);

        var ramUnit1 = ram.Units[0].Id;
        var ramUnit2 = ram.Units[1].Id;
        var gpuUnit = gpu.Units[0].Id;
        var cableUnit1 = cable.Units[0].Id;
        var cableUnit2 = cable.Units[1].Id;
        var cableUnit3 = cable.Units[2].Id;

        await retail.StockItems.SetUnitSerialAsync(ramUnit1, new UnitSerialRequest("SN-RAM-001"), true, true);
        await retail.StockItems.SetUnitSerialAsync(ramUnit2, new UnitSerialRequest("SN-RAM-002"), true, true);
        await retail.StockItems.SetUnitSerialAsync(gpuUnit, new UnitSerialRequest("SN-GPU-ORIG-001"), true, true);
        await retail.StockItems.SetUnitSerialAsync(cableUnit1, new UnitSerialRequest("SN-CBL-001"), true, true);
        await retail.StockItems.SetUnitSerialAsync(cableUnit2, new UnitSerialRequest("SN-CBL-002"), true, true);
        // cableUnit3 intentionally has no serial.

        var build = await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Gaming Rig", [ramUnit1, ramUnit2, gpuUnit]));
        build = await retail.Assemblies.UpdateAssemblyAsync(build.Id,
            new AssemblyUpdateRequest(build.Name, "تجميعة", "Gaming Rig", 31000m, build.RowVersion, SellMode: AssemblySellMode.Full));
        build = await retail.Assemblies.SetAssemblyPublishedAsync(build.Id, true, build.RowVersion);

        // Order #1: 1 whole build + 3 repeated HDMI cables (2 with serial, 1 missing with internal reason).
        var order1 = await retail.CheckoutAsync(Checkout(
            [BuildLine(build.Id), StockLine(cable.Id, 3)],
            fulfillment: OrderFulfillment.Pickup,
            payment: OrderPaymentMethod.CashOnDelivery));
        var prep1 = await retail.StatusesAsync(order1, OrderStatus.Confirmed, OrderStatus.Preparing);
        var delivered1 = await retail.OrderStatus.UpdateStatusAsync(prep1.Id,
            new OrderStatusRequest(OrderStatus.Delivered, null, prep1.RowVersion,
                [new MissingSerialExceptionInput(cableUnit3, "OEM accessory pack has no barcode/serial")]),
            Actor, Reservation, TestInvoicePolicy);

        // Verify Order #1 invoice lists EVERY unit individually (3 inside build + 3 inside repeated cable line).
        var retailFactory = new TestRetailDbContextFactory(new DbContextOptionsBuilder<RetailDbContext>().UseNpgsql(database.ConnectionString).Options);
        var invoices = new InvoiceService(retailFactory, clock);
        var inv1Before = await invoices.GetForOrderAsync(delivered1.Id);
        Assert.Equal(2, inv1Before.Lines.Count);

        var buildLine = Assert.Single(inv1Before.Lines, l => l.BuildCode == build.Code);
        Assert.Equal(3, buildLine.Parts.Count);
        Assert.Equal(new string?[] { "SN-GPU-ORIG-001", "SN-RAM-001", "SN-RAM-002" },
            buildLine.Parts.Select(p => p.SerialNumber).OrderBy(s => s, StringComparer.Ordinal).ToArray());

        var cableLine = Assert.Single(inv1Before.Lines, l => l.Code == cable.Code);
        Assert.Equal(3, cableLine.Parts.Count);
        Assert.Equal(2, cableLine.Parts.Count(p => p.SerialState == UnitSerialState.Present && p.SerialNumber is not null));
        Assert.Equal(1, cableLine.Parts.Count(p => p.SerialState == UnitSerialState.Missing && p.SerialNumber is null));

        // Verify customer tracking & customer order views NEVER expose internal reason.
        var trackingJson = JsonSerializer.Serialize(await retail.Tracking.GetAsync(order1.TrackingToken));
        Assert.DoesNotContain("OEM accessory pack", trackingJson, StringComparison.OrdinalIgnoreCase);

        // Pay Order #1 so we can open a return on the GPU.
        var cash = (await retail.Money.ListAsync()).First();
        var paid1 = await retail.Payments.AddPaymentAsync(delivered1.Id,
            new OrderPaymentRequest(OrderPaymentMethod.Cash, delivered1.Total, null, delivered1.RowVersion, cash.Id), Actor);
        var order1Detail = await retail.Orders.GetAdminOrderDetailAsync(paid1.Id, includeSerials: true);
        var gpuOrderUnit = order1Detail.Units.Single(u => u.UnitId == gpuUnit);

        // Return GPU -> inspect back to Available -> edit serial -> resell on Order #2!
        var ret = await retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(paid1.Id, gpuOrderUnit.OrderItemId, gpuUnit, gpuOrderUnit.MaxRefund, "Customer upgraded"), Actor);
        await retail.Returns.InspectReturnAsync(ret.Id,
            new ReturnInspectRequest("New", "Clean return", ret.RowVersion, cash.Id), Actor);

        // GPU is now Available again; staff updates its serial before resale.
        await retail.StockItems.SetUnitSerialAsync(gpuUnit, new UnitSerialRequest("SN-GPU-RESOLD-999"), true, true);

        // Resell the same physical GPU unit on Order #2 and deliver.
        var order2 = await retail.CheckoutAsync(Checkout(
            [StockLine(gpu.Id, 1)],
            fulfillment: OrderFulfillment.Pickup,
            payment: OrderPaymentMethod.CashOnDelivery));
        var prep2 = await retail.StatusesAsync(order2, OrderStatus.Confirmed, OrderStatus.Preparing);
        var delivered2 = await retail.OrderStatus.UpdateStatusAsync(prep2.Id,
            new OrderStatusRequest(OrderStatus.Delivered, null, prep2.RowVersion),
            Actor, Reservation, TestInvoicePolicy);

        // Reprint Order #1 invoice AND reload Order #1 admin detail: STILL shows SN-GPU-ORIG-001!
        var inv1Reprint = await invoices.GetByTokenAsync(inv1Before.AccessToken);
        var inv1BuildPartGpu = inv1Reprint.Lines.Single(l => l.BuildCode == build.Code).Parts.Single(p => p.Code == gpu.Code);
        Assert.Equal("SN-GPU-ORIG-001", inv1BuildPartGpu.SerialNumber);
        Assert.Equal(UnitSerialState.Present, inv1BuildPartGpu.SerialState);

        var order1Reloaded = await retail.Orders.GetAdminOrderDetailAsync(paid1.Id, includeSerials: true);
        Assert.Equal("SN-GPU-ORIG-001", order1Reloaded.Units.Single(u => u.UnitId == gpuUnit).SerialNumber);

        // Order #2 invoice shows the new resold serial SN-GPU-RESOLD-999!
        var inv2 = await invoices.GetForOrderAsync(delivered2.Id);
        var inv2Gpu = Assert.Single(Assert.Single(inv2.Lines).Parts);
        Assert.Equal("SN-GPU-RESOLD-999", inv2Gpu.SerialNumber);
        Assert.Equal(UnitSerialState.Present, inv2Gpu.SerialState);
    }

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private sealed class TestRetailDbContextFactory(DbContextOptions<RetailDbContext> options) : IDbContextFactory<RetailDbContext>
    {
        public RetailDbContext CreateDbContext() => new(options);
    }
}
