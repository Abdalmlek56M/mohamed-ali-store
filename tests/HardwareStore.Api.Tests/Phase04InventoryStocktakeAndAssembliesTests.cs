using System.Net;
using System.Net.Http.Json;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Xunit;
using static HardwareStore.Api.Tests.RetailReceipts;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 04 PostgreSQL 17 integration suite: MaxDisplayedCount end-to-end, scheduled publish/unpublish windows,
/// DisplayOnly assembly lifecycle + Builder matching + serial redaction, StockItem name sync + restock validation,
/// dedicated Stocktake suite (with permission-scoped export), and DEC-01 Retail independence from legacy warehouses.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase04InventoryStocktakeAndAssembliesTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly Guid Actor = Guid.NewGuid();
    private static readonly InvoicePolicy TestInvoicePolicy = new("INV", "Test Seller", BusinessZone);

    private sealed class SimpleRetailFactory(string connectionString) : IDbContextFactory<RetailDbContext>
    {
        private readonly DbContextOptions<RetailDbContext> _options =
            new DbContextOptionsBuilder<RetailDbContext>().UseNpgsql(connectionString).Options;
        public RetailDbContext CreateDbContext() => new(_options);
    }

    private static async Task<StockItemAdminView> SetScheduleAndCapAsync(
        RetailTestServices retail, StockItemAdminView item, int? maxDisplayedCount = null,
        DateTimeOffset? publishAtUtc = null, DateTimeOffset? unpublishAtUtc = null, string? modelName = null) =>
        await retail.StockItems.UpdateAsync(item.Id, new StockItemUpdate(
            modelName ?? item.ModelName, item.CategoryId, item.BrandId, item.ProductId, item.Price,
            item.WithBoardExtra, item.AloneExtra, item.WarrantyLabel, item.WarrantyMonths, item.HasBox,
            item.IsHidden, item.InternalNote, item.Specs, item.RowVersion, item.PriceOptions,
            item.ExcludedFromStockValue, item.Description, item.DescriptionEn,
            publishAtUtc, unpublishAtUtc, maxDisplayedCount));

    private static async Task<StockItemAdminView> PublishedInCategoryAsync(
        RetailTestServices retail, string model, int quantity, decimal price, decimal cost, Guid categoryId)
    {
        var item = await retail.ReceiveItemAsync(new ReceiptLine(model, "New", quantity, cost, price, CategoryId: categoryId));
        await retail.PublishAsync(item);
        return await retail.StockItems.GetAsync(item.Id, true, true);
    }

    [Fact]
    public async Task MaxDisplayedCount_caps_storefront_cards_builder_online_checkout_and_display_only_builds_but_not_pos()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);
        var retailFactory = new SimpleRetailFactory(database.ConnectionString);
        var categoryId = Guid.NewGuid();

        var item = await PublishedInCategoryAsync(retail, "Capped SSD 1TB", 5, 3200m, cost: 2500m, categoryId: categoryId);
        item = await SetScheduleAndCapAsync(retail, item, maxDisplayedCount: 2);

        // StoreItemService: List, Get, GetCards all report capped Available == 2.
        var store = new StoreItemService(retailFactory, timeProvider: clock);
        var list = await store.ListAsync(new StoreItemQuery());
        Assert.Equal(2, Assert.Single(list.Items).Available);
        var detail = await store.GetAsync(item.Code);
        Assert.Equal(2, detail.Available);
        var cards = await store.GetCardsAsync([item.Code]);
        Assert.Equal(2, Assert.Single(cards).Available);

        // BuilderItemService: Options & GetByCodes report capped Available == 2.
        var builder = new BuilderItemService(retailFactory, clock);
        var options = await builder.ListOptionsAsync([categoryId], null, null, 1, 20);
        Assert.Equal(2, Assert.Single(options.Items).Available);
        var byCode = await builder.GetByCodesAsync([item.Code]);
        Assert.Equal(2, Assert.Single(byCode).Available);

        // DisplayOnly assembly referencing this capped item reports capped Copies == 2.
        var build = await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("DisplayOnly SSD Rig", null));
        build = await retail.Assemblies.UpdateAssemblyAsync(build.Id,
            new AssemblyUpdateRequest(build.Name, "تجميعة عرض", "Display Rig", 3500m, build.RowVersion, StockMode: AssemblyStockMode.DisplayOnly));
        build = await retail.Parts.SetPlannedPartsAsync(build.Id,
            new AssemblyPlannedPartsRequest([new PlannedPartInput(null, item.ModelName, categoryId, null, 3200m, item.Id)], build.RowVersion));
        build = await retail.Assemblies.SetAssemblyPublishedAsync(build.Id, true, build.RowVersion);
        var publicBuilds = await retail.Assemblies.ListPublishedAssembliesAsync(new AssemblyStoreQuery());
        Assert.Equal(2, Assert.Single(publicBuilds).Copies);

        // Online checkout capped at MaxDisplayedCount (qty 3 -> 409; qty 2 -> succeeds).
        var overCapEx = await Assert.ThrowsAsync<RetailException>(() => retail.CheckoutAsync(Checkout([StockLine(item.Id, 3)])));
        Assert.Equal(409, overCapEx.StatusCode);

        var onlineOk = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 2)]));
        Assert.Equal(OrderStatus.New, onlineOk.Status);

        // POS sale is NOT capped by MaxDisplayedCount (qty 4 out of 5 real available units succeeds!).
        var cash = (await retail.Money.ListAsync()).First();
        var pos = await retail.Pos.SellAsync(Sale([StockLine(item.Id, 4)], confirm: true,
            payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 12800m, cash.Id)]), PosUnlimited, Actor);
        Assert.Equal(4, Assert.Single(pos.Items).Quantity);
    }

    [Fact]
    public async Task Scheduled_publish_and_unpublish_windows_filter_cards_builder_and_notify_lookup()
    {
        var database = await fixture.CreateDatabaseAsync();
        var start = new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero);
        var clock = new MutableTimeProvider(start);
        var retail = database.CreateRetailServices(clock);
        var retailFactory = new SimpleRetailFactory(database.ConnectionString);
        var categoryId = Guid.NewGuid();

        var futureItem = await PublishedInCategoryAsync(retail, "Future GPU", 2, 12000m, cost: 9000m, categoryId: categoryId);
        futureItem = await SetScheduleAndCapAsync(retail, futureItem, publishAtUtc: start.AddHours(2), unpublishAtUtc: start.AddHours(6));

        var store = new StoreItemService(retailFactory, timeProvider: clock);
        var builder = new BuilderItemService(retailFactory, clock);
        var lookup = new StockModelLookupService(retailFactory, clock);
        var modelKey = (await lookup.FindByCodeAsync(futureItem.Code))!.ModelKey;

        // Before PublishAtUtc: hidden everywhere (GetCards, Builder Options/GetByCodes, NotifyMe lookup).
        Assert.Empty(await store.GetCardsAsync([futureItem.Code]));
        Assert.Single(await store.GetCardsAsync([futureItem.Code], includeScheduled: true));
        Assert.Empty((await builder.ListOptionsAsync([categoryId], null, null, 1, 20)).Items);
        Assert.Empty(await builder.GetByCodesAsync([futureItem.Code]));
        Assert.Empty(await lookup.FindAvailableAsync([modelKey]));

        // Inside [PublishAtUtc, UnpublishAtUtc): visible everywhere.
        clock.Advance(TimeSpan.FromHours(3));
        Assert.Single(await store.GetCardsAsync([futureItem.Code]));
        Assert.Single((await builder.ListOptionsAsync([categoryId], null, null, 1, 20)).Items);
        Assert.Single(await builder.GetByCodesAsync([futureItem.Code]));
        Assert.True((await lookup.FindAvailableAsync([modelKey])).ContainsKey(modelKey));

        // At/after UnpublishAtUtc: hidden everywhere again.
        clock.Advance(TimeSpan.FromHours(4));
        Assert.Empty(await store.GetCardsAsync([futureItem.Code]));
        Assert.Empty((await builder.ListOptionsAsync([categoryId], null, null, 1, 20)).Items);
        Assert.Empty(await builder.GetByCodesAsync([futureItem.Code]));
        Assert.Empty(await lookup.FindAvailableAsync([modelKey]));
    }

    [Fact]
    public async Task DisplayOnly_assembly_lifecycle_invariants_copy_builder_matching_and_serial_redaction()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);
        var retailFactory = new SimpleRetailFactory(database.ConnectionString);
        var cpuCat = Guid.NewGuid();
        var gpuCat = Guid.NewGuid();

        var cpu = await PublishedInCategoryAsync(retail, "Ryzen 5 5600", 2, 6000m, cost: 4800m, categoryId: cpuCat);
        var gpu = await PublishedInCategoryAsync(retail, "RX 6600", 2, 11000m, cost: 9200m, categoryId: gpuCat);
        await retail.StockItems.SetUnitSerialAsync(cpu.Units[0].Id, new UnitSerialRequest("SN-ASM-SECRET-CPU"), true, true);

        // 1. DisplayOnly assembly creation + blocking physical unit attachment (AddPart, AddNewPart, RemovePart target).
        var display = await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Display Build", null));
        display = await retail.Assemblies.UpdateAssemblyAsync(display.Id,
            new AssemblyUpdateRequest(display.Name, "تجميعة عرض", "Display Build", 16500m, display.RowVersion, StockMode: AssemblyStockMode.DisplayOnly));
        display = await retail.Parts.SetPlannedPartsAsync(display.Id, new AssemblyPlannedPartsRequest([
            new PlannedPartInput(null, cpu.ModelName, cpuCat, null, 6000m, cpu.Id),
            new PlannedPartInput(null, gpu.ModelName, gpuCat, null, 11000m, gpu.Id)
        ], display.RowVersion));

        Assert.Equal(409, (await Assert.ThrowsAsync<RetailException>(() =>
            retail.Parts.AddPartAsync(display.Id, new AssemblyAddPartRequest(cpu.Units[0].Id, display.RowVersion)))).StatusCode);
        Assert.Equal(409, (await Assert.ThrowsAsync<RetailException>(() =>
            retail.Parts.AddNewPartAsync(display.Id, new AssemblyNewPartRequest(new ReceiptLine("Extra RAM", "New", 1, 1000m, 1500m), display.RowVersion)))).StatusCode);

        // Publish DisplayOnly build.
        display = await retail.Assemblies.SetAssemblyPublishedAsync(display.Id, true, display.RowVersion);
        Assert.Equal(AssemblyStatus.Published, display.Status);

        // Published invariants: SalePrice <= 0 rejected (400), DisplayOnly -> Reserved while published rejected (409), clearing planned parts rejected (409).
        Assert.Equal(400, (await Assert.ThrowsAsync<RetailException>(() =>
            retail.Assemblies.UpdateAssemblyAsync(display.Id, new AssemblyUpdateRequest(display.Name, "تجميعة", "Display", 0m, display.RowVersion, StockMode: AssemblyStockMode.DisplayOnly)))).StatusCode);
        Assert.Equal(409, (await Assert.ThrowsAsync<RetailException>(() =>
            retail.Assemblies.UpdateAssemblyAsync(display.Id, new AssemblyUpdateRequest(display.Name, "تجميعة", "Display", 16500m, display.RowVersion, StockMode: AssemblyStockMode.Reserved)))).StatusCode);
        Assert.Equal(400, (await Assert.ThrowsAsync<RetailException>(() =>
            retail.Parts.SetPlannedPartsAsync(display.Id, new AssemblyPlannedPartsRequest([], display.RowVersion)))).StatusCode);

        // Copy preserves StockMode == DisplayOnly.
        var copyService = new AssemblyCopyService(retailFactory, clock);
        var copies = await copyService.CopyAsync(display.Id, new AssemblyCopyRequest(1));
        Assert.Equal(AssemblyStockMode.DisplayOnly, Assert.Single(copies).StockMode);

        // Builder MatchBuildAsync resolves DisplayOnly build from PlannedParts!
        var builder = new BuilderItemService(retailFactory, clock);
        var matched = await builder.MatchBuildAsync(display.Code);
        Assert.Equal(display.Code, matched.Code);
        Assert.Equal(2, matched.Parts.Count);
        Assert.All(matched.Parts, p => Assert.NotNull(p.Match));

        // DisplayOnly checkout claims units on confirmation and releases them back to Available on cancel.
        var order = await retail.CheckoutAsync(Checkout([BuildLine(display.Id)], fulfillment: OrderFulfillment.Pickup));
        var confirmed = await retail.OrderStatus.UpdateStatusAsync(order.Id,
            new OrderStatusRequest(OrderStatus.Confirmed, null, order.RowVersion), Actor, Reservation, TestInvoicePolicy);
        Assert.Equal(1, (await retail.StockItems.GetAsync(cpu.Id, true, true)).AvailableCount);
        Assert.Equal(1, (await retail.StockItems.GetAsync(gpu.Id, true, true)).AvailableCount);
        await retail.OrderStatus.UpdateStatusAsync(confirmed.Id,
            new OrderStatusRequest(OrderStatus.Cancelled, "Released", confirmed.RowVersion), Actor, Reservation, TestInvoicePolicy);
        Assert.Equal(2, (await retail.StockItems.GetAsync(cpu.Id, true, true)).AvailableCount);
        Assert.Equal(2, (await retail.StockItems.GetAsync(gpu.Id, true, true)).AvailableCount);

        // 2. Reserved assembly: removing last unit from Published build auto-demotes to Draft; Move to DisplayOnly target rejected (409).
        var reserved = await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Reserved Rig", [cpu.Units[0].Id]));
        reserved = await retail.Assemblies.UpdateAssemblyAsync(reserved.Id,
            new AssemblyUpdateRequest(reserved.Name, "تجميعة محجوزة", "Reserved Rig", 6500m, reserved.RowVersion));
        reserved = await retail.Assemblies.SetAssemblyPublishedAsync(reserved.Id, true, reserved.RowVersion);

        // Serial redaction on AssemblyService.GetAsync.
        var withoutSerials = await retail.Assemblies.GetAsync(reserved.Id, includeCosts: false, includeSerials: false);
        Assert.Null(Assert.Single(withoutSerials.Units).SerialNumber);
        var withSerials = await retail.Assemblies.GetAsync(reserved.Id, includeCosts: false, includeSerials: true);
        Assert.Equal("SN-ASM-SECRET-CPU", Assert.Single(withSerials.Units).SerialNumber);

        // Moving part from Reserved into DisplayOnly target fails with 409.
        Assert.Equal(409, (await Assert.ThrowsAsync<RetailException>(() =>
            retail.Parts.RemovePartAsync(reserved.Id, cpu.Units[0].Id,
                new AssemblyRemovePartRequest(reserved.RowVersion, display.Id, display.RowVersion)))).StatusCode);

        // Removing the last unit from a Published Reserved build demotes it to Draft.
        var emptied = Assert.Single(await retail.Parts.RemovePartAsync(reserved.Id, cpu.Units[0].Id, new AssemblyRemovePartRequest(reserved.RowVersion)));
        Assert.Equal(AssemblyStatus.Draft, emptied.Status);
        Assert.Empty(emptied.Units);
    }

    [Fact]
    public async Task StockItem_update_syncs_unsold_unit_names_only_and_restock_validates_serials()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var item = await retail.PublishedItemAsync("Old Model Name", 2, 1500m, cost: 1000m);

        // Sell 1 unit so 1 is Sold and 1 remains Available.
        var order = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], fulfillment: OrderFulfillment.Pickup));
        var confirmed = await retail.OrderStatus.UpdateStatusAsync(order.Id,
            new OrderStatusRequest(OrderStatus.Confirmed, null, order.RowVersion), Actor, Reservation, TestInvoicePolicy);
        var soldUnitId = Assert.Single((await retail.Orders.GetAdminOrderDetailAsync(confirmed.Id, includeSerials: true)).Units).UnitId;
        var unsoldUnitId = item.Units.Single(u => u.Id != soldUnitId).Id;

        // Rename StockItem (reload after photo uploads incremented RowVersion).
        item = await retail.StockItems.GetAsync(item.Id, true, true);
        item = await SetScheduleAndCapAsync(retail, item, modelName: "Renamed Model Pro");

        await using (var db = database.CreateRetailContext())
        {
            var unsold = await db.Units.AsNoTracking().SingleAsync(u => u.Id == unsoldUnitId);
            var sold = await db.Units.AsNoTracking().SingleAsync(u => u.Id == soldUnitId);
            Assert.Equal("Renamed Model Pro", unsold.Name);
            Assert.Equal("Old Model Name", sold.Name);
        }

        // Restock rejects control characters (400) and duplicate serials (409).
        Assert.Equal(400, (await Assert.ThrowsAsync<RetailException>(() =>
            retail.StockItems.RestockAsync(item.Id, new RestockRequest(1, 1000m, SerialNumbers: ["BAD\u0000SN"])))).StatusCode);

        await retail.StockItems.SetUnitSerialAsync(unsoldUnitId, new UnitSerialRequest("SN-UNIQUE-RESTOCK"), true, true);
        Assert.Equal(409, (await Assert.ThrowsAsync<RetailException>(() =>
            retail.StockItems.RestockAsync(item.Id, new RestockRequest(1, 1000m, SerialNumbers: ["SN-UNIQUE-RESTOCK"])))).StatusCode);
    }

    [Fact]
    public async Task Stocktake_end_to_end_scan_overage_validation_complete_and_permission_scoped_export()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);
        var stocktakes = new StocktakeService(new SimpleRetailFactory(database.ConnectionString), clock, BusinessZone);

        var gpu = await retail.PublishedItemAsync("Stocktake GPU", 2, 9000m, cost: 7000m);
        var ram = await retail.PublishedItemAsync("Stocktake RAM", 1, 1500m, cost: 1100m);
        var gpuUnit1 = gpu.Units[0].Id;
        var gpuUnit2 = gpu.Units[1].Id;
        var ramUnit = ram.Units[0].Id;
        await retail.StockItems.SetUnitSerialAsync(gpuUnit1, new UnitSerialRequest("SN-ST-GPU-1"), true, true);
        await retail.StockItems.SetUnitSerialAsync(ramUnit, new UnitSerialRequest("SN-ST-RAM-1"), true, true);

        // Create session (expected = 3 available units).
        var session = await stocktakes.CreateAsync(new StocktakeCreateRequest("Monthly Count", "Shelf A"), Actor);
        Assert.Equal(3, session.ExpectedCount);

        // Scan by serial (matched), duplicate scan (duplicate = true), scan by MA code (matched), scan by MA code again (overage -> Unexpected), unknown code (Unknown), >128 chars (400).
        var r1 = await stocktakes.ScanAsync(session.Id, new StocktakeScanRequest("SN-ST-GPU-1"), Actor, includeSerials: true);
        Assert.Equal(StocktakeScanOutcome.Matched, r1.Scan!.Outcome);
        Assert.False(r1.Duplicate);

        var rDup = await stocktakes.ScanAsync(session.Id, new StocktakeScanRequest("SN-ST-GPU-1"), Actor, includeSerials: true);
        Assert.True(rDup.Duplicate);

        var r2 = await stocktakes.ScanAsync(session.Id, new StocktakeScanRequest(gpu.Code), Actor, includeSerials: true);
        Assert.Equal(StocktakeScanOutcome.Matched, r2.Scan!.Outcome);
        Assert.Equal(gpuUnit2, r2.Scan.UnitId);

        // All 2 units of GPU are now scanned; 3rd scan of gpu.Code logs overage (Unexpected).
        var rOver = await stocktakes.ScanAsync(session.Id, new StocktakeScanRequest(gpu.Code), Actor, includeSerials: true);
        Assert.Equal(StocktakeScanOutcome.Unexpected, rOver.Scan!.Outcome);

        var rUnknown = await stocktakes.ScanAsync(session.Id, new StocktakeScanRequest("SN-NOT-IN-SYSTEM"), Actor, includeSerials: true);
        Assert.Equal(StocktakeScanOutcome.Unknown, rUnknown.Scan!.Outcome);

        Assert.Equal(400, (await Assert.ThrowsAsync<RetailException>(() =>
            stocktakes.ScanAsync(session.Id, new StocktakeScanRequest(new string('A', 129)), Actor, includeSerials: true))).StatusCode);

        // Remove the unknown scan, then complete (RAM unit remains missing).
        await stocktakes.RemoveScanAsync(session.Id, rUnknown.Scan.Id);
        var latestDetail = await stocktakes.GetDetailAsync(session.Id, includeCosts: false, includeSerials: false);
        Assert.All(latestDetail.Scans, s => Assert.Null(s.SerialNumber));
        Assert.All(latestDetail.MissingUnits, m => { Assert.Null(m.SerialNumber); Assert.Null(m.AcquisitionCost); });

        var completed = await stocktakes.CompleteAsync(session.Id,
            new StocktakeCompleteRequest("RAM missing from shelf", latestDetail.Session.RowVersion), Actor);
        Assert.Equal(StocktakeStatus.Completed, completed.Status);
        Assert.Equal((3, 2, 1, 1), (completed.ExpectedCount, completed.MatchedCount, completed.MissingCount, completed.ExtraCount));

        // Export respects both includeCosts and includeSerials: omits "Serial" and "Cost" columns when denied!
        var (_, noPermsTable) = await stocktakes.ExportAsync(session.Id, includeCosts: false, includeSerials: false);
        Assert.DoesNotContain(noPermsTable.Columns, c => c.Contains("serial", StringComparison.OrdinalIgnoreCase) || c.Contains("cost", StringComparison.OrdinalIgnoreCase));

        var (_, fullPermsTable) = await stocktakes.ExportAsync(session.Id, includeCosts: true, includeSerials: true);
        Assert.Contains(fullPermsTable.Columns, c => c.Contains("serial", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(fullPermsTable.Columns, c => c.Contains("cost", StringComparison.OrdinalIgnoreCase));

        // Cancel flow on a second session.
        var session2 = await stocktakes.CreateAsync(new StocktakeCreateRequest("Cancel Test", null), Actor);
        var cancelled = await stocktakes.CancelAsync(session2.Id, session2.RowVersion);
        Assert.Equal(StocktakeStatus.Cancelled, cancelled.Status);
    }

    [Fact]
    public async Task Retail_inventory_and_sales_operate_independently_when_legacy_warehouses_feature_flag_is_disabled()
    {
        var database = await fixture.CreateDatabaseAsync();
        await AdminApiFactory.StaffAsync(database, "dec01-staff@example.test",
            "Inventory.View", "Inventory.StockAdjust", "Catalog.ManageProducts", "Sales.ViewOrders", "Sales.CreatePOS");

        await using var baseFactory = AdminApiFactory.Create(database.ConnectionString);
        await using var apiFactory = baseFactory.WithWebHostBuilder(builder =>
            builder.UseSetting("Features:LegacyWarehousesEnabled", "false"));

        using var client = apiFactory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { HandleCookies = true });
        await TestSignIn.SignInAsync(client, apiFactory.Services, "dec01-staff@example.test");

        // Legacy warehouse endpoint is not mapped (404).
        var legacyRes = await client.GetAsync("/api/v1/admin/inventory/warehouses");
        Assert.Equal(HttpStatusCode.NotFound, legacyRes.StatusCode);

        // Retail stock items, units, assemblies, and stocktakes operate cleanly.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/admin/retail/stock-items")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/admin/retail/units")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/admin/retail/assemblies")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/admin/retail/stocktakes")).StatusCode);
    }
}
