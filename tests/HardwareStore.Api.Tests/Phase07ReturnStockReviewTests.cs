using System.Net;
using System.Net.Http.Json;
using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase07ReturnStockReviewTests(OwnerBootstrapPostgreSqlFixture fixture) : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly Guid Actor = Guid.NewGuid();
    private const string ReturnsPath = "/api/v1/admin/retail/returns";

    [Theory]
    [InlineData("Used", true)]
    [InlineData("Open Box", false)]
    public async Task Stock_manager_relists_once_at_the_confirmed_price_and_preserves_the_physical_unit_and_sale(string inspection, bool useMatch)
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        const string model = "RTX 3060 P07";
        var purchaseLine = Guid.NewGuid();
        var purchaseDate = new DateOnly(2025, 12, 12);
        var receipt = await retail.Units.ReceiveAsync(new ReceiveRequest(Guid.NewGuid(), null,
            new ReceiptSource("Supplier", "Test source", "Purchase", purchaseDate),
            [new ReceiptLine(model, StockCondition.New, 1, 120m, 300m, SerialNumber: "RL-123", PurchaseLineId: purchaseLine)]), Actor);
        var original = Assert.Single(receipt.Items);
        var matching = await retail.ReceiveItemAsync(new ReceiptLine(model, StockCondition.Used, 1, 100m, 222m,
            WarrantyLabel: "Other piece", WarrantyMonths: 1));
        var unrelated = await retail.ReceiveItemAsync(new ReceiptLine("Unrelated model", StockCondition.Used, 1, 100m, 450m));
        var build = useMatch ? await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Returned build", [Assert.Single(original.Units).Id])) : null;
        var sale = build is null ? RetailMoney.PaidSale(original, 300m) : Sale([BuildLine(build.Id, 300m)],
            payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 300m, null)]);
        var order = await retail.CompletedSaleAsync(sale);
        var line = Assert.Single(order.Items);
        var unitId = Assert.Single(line.Components).UnitId;
        var pending = await retail.Returns.CreateReturnAsync(new ReturnCreateRequest(order.Id, line.Id, unitId, 0m, "Returned"), Actor);

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        const string stockEmail = "stock-review@example.test";
        const string salesEmail = "returns-only@example.test";
        var managerId = await AdminApiFactory.StaffAsync(database, stockEmail, "Inventory.StockAdjust");
        await AdminApiFactory.StaffAsync(database, salesEmail, "Sales.ProcessReturn", "Sales.ViewOrders", "Inventory.View");
        using var manager = await AdminApiFactory.SignedInAsync(factory, stockEmail);
        using var processor = await AdminApiFactory.SignedInAsync(factory, salesEmail);
        var relistPath = $"{ReturnsPath}/{pending.Id}/relist";
        var optionsPath = $"{relistPath}-options";
        const string queuePath = $"{ReturnsPath}/stock-review";
        var pendingRequest = new ReturnRelistRequest(pending.RowVersion, original.Id, original.RowVersion, 180m);
        using var deniedQueue = await processor.GetAsync(queuePath);
        using var deniedOptions = await processor.GetAsync(optionsPath);
        Assert.Equal(HttpStatusCode.Forbidden, deniedQueue.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, deniedOptions.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, await PostAsync(processor, relistPath, pendingRequest));
        Assert.Equal(HttpStatusCode.Conflict, await PostAsync(manager, relistPath, pendingRequest));

        var inspected = await retail.Returns.InspectReturnAsync(pending.Id, new ReturnInspectRequest(inspection, null, pending.RowVersion), Actor);
        var queue = await manager.GetFromJsonAsync<PagedResult<ReturnStockReviewEntry>>(queuePath);
        Assert.Equal(pending.Id, Assert.Single(queue!.Items).ReturnId);
        var options = await manager.GetFromJsonAsync<ReturnRelistOptions>(optionsPath);
        Assert.NotNull(options);
        Assert.Equal(original.Id, options.Original.Id);
        var match = Assert.Single(options.Matches);
        Assert.Equal(matching.Id, match.Id);
        Assert.Equal(222m, match.Price);
        var selected = useMatch ? match : options.Original;
        var price = useMatch ? selected.Price : 188.77m;
        var request = new ReturnRelistRequest(inspected.RowVersion, selected.Id, selected.RowVersion, price);
        Assert.Equal(HttpStatusCode.BadRequest, await PostAsync(manager, relistPath, request with { Price = 0m }));
        Assert.Equal(HttpStatusCode.BadRequest, await PostAsync(manager, relistPath, request with { Price = 1.123m }));
        Assert.Equal(HttpStatusCode.Conflict, await PostAsync(manager, relistPath, request with { RowVersion = pending.RowVersion }));
        Assert.Equal(HttpStatusCode.Conflict, await PostAsync(manager, relistPath, request with { TemplateStockItemId = unrelated.Id }));
        Assert.Equal(HttpStatusCode.Conflict, await PostAsync(manager, relistPath, request with { TemplateRowVersion = selected.RowVersion + 1 }));
        Assert.Equal(HttpStatusCode.Conflict, await PostAsync(manager, relistPath,
            request with { TemplateStockItemId = match.Id, TemplateRowVersion = match.RowVersion, Price = 223m }));

        await using var db = database.CreateRetailContext();
        var before = await db.Units.AsNoTracking().SingleAsync(unit => unit.Id == unitId);
        var orderVersion = await db.Orders.Where(item => item.Id == order.Id).Select(item => item.RowVersion).SingleAsync();
        var attempts = await Task.WhenAll(TestSignIn.PostJsonAsync(manager, relistPath, request),
            TestSignIn.PostJsonAsync(manager, relistPath, request));
        try
        {
            Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict], attempts.Select(response => response.StatusCode).Order());
            var result = await attempts.Single(response => response.IsSuccessStatusCode).Content.ReadFromJsonAsync<ReturnRelistResult>();
            Assert.NotNull(result);
            Assert.Equal(unitId, result.UnitId);
            Assert.Equal(price, result.Price);

            var unit = await db.Units.Include(item => item.StockItem).SingleAsync(item => item.Id == unitId);
            Assert.Equal(before.SerialNumber, unit.SerialNumber);
            Assert.Equal(before.ReceiptId, unit.ReceiptId);
            Assert.Equal(purchaseLine, unit.PurchaseLineId);
            Assert.Equal(before.SourceName, unit.SourceName);
            Assert.Equal(before.SourceType, unit.SourceType);
            Assert.Equal(before.PurchaseKind, unit.PurchaseKind);
            Assert.Equal(purchaseDate, unit.PurchaseDate);
            Assert.Equal(before.ReceivedAtUtc, unit.ReceivedAtUtc);
            Assert.Equal(before.CreatedAtUtc, unit.CreatedAtUtc);
            Assert.Equal(before.AcquisitionCost, unit.AcquisitionCost);
            Assert.Equal(StockCondition.Used, unit.Condition);
            Assert.Equal(UnitStatus.Available, unit.Status);
            Assert.Equal(inspection, unit.InspectionCondition);
            Assert.Equal(result.StockItemId, unit.StockItem.Id);
            Assert.Equal(price, unit.StockItem.Price);
            Assert.True(unit.StockItem.IsHidden);
            Assert.Empty(unit.StockItem.Photos);
            Assert.Null(unit.StockItem.WarrantyLabel);
            Assert.Equal(4, await db.StockItems.CountAsync());
            Assert.False(await db.AssemblyUnits.AnyAsync(link => link.UnitId == unitId));
            Assert.Equal(222m, await db.StockItems.Where(item => item.Id == matching.Id).Select(item => item.Price).SingleAsync());
            Assert.Equal(300m, await db.StockItems.Where(item => item.Id == original.Id).Select(item => item.Price).SingleAsync());
            Assert.Equal(orderVersion, await db.Orders.Where(item => item.Id == order.Id).Select(item => item.RowVersion).SingleAsync());
            var originalReturn = await db.OrderReturns.SingleAsync();
            Assert.Equal(inspected.RowVersion, originalReturn.RowVersion);
            Assert.Equal(original.Code, originalReturn.ItemCode);
            var trace = await db.OrderEvents.SingleAsync(item => item.EventType == "Return:Relisted");
            Assert.Equal(managerId, trace.ActorUserAccountId);
            Assert.Contains(pending.Id.ToString(), trace.Notes);
            Assert.Contains(result.StockItemCode, trace.Notes);

            await using var audit = database.CreateAuditContext();
            Assert.True(await audit.AuditEntries.AnyAsync(item => item.Entity == "inventory_units"
                && item.EntityId == unitId.ToString() && item.ActorUserId == managerId));
            var originalDetail = await retail.Orders.GetAdminOrderDetailAsync(order.Id, includeSerials: true);
            var originalUnit = Assert.Single(originalDetail.Units);
            Assert.Equal(original.Code, originalUnit.StockItemCode);
            Assert.Equal(StockCondition.New, originalUnit.Condition);
            await using var scope = factory.Services.CreateAsyncScope();
            var invoices = scope.ServiceProvider.GetRequiredService<InvoiceService>();
            var invoice = await invoices.GetForOrderAsync(order.Id);
            var issuedPart = Assert.Single(Assert.Single(invoice.Lines).Parts);
            Assert.Equal(original.Code, issuedPart.Code);
            Assert.Equal(StockCondition.New, issuedPart.Condition);
            Assert.Equal("RL-123", issuedPart.SerialNumber);
            using var after = await manager.GetAsync(optionsPath);
            Assert.Equal(HttpStatusCode.Conflict, after.StatusCode);
            Assert.Empty((await manager.GetFromJsonAsync<PagedResult<ReturnStockReviewEntry>>(queuePath))!.Items);

            var newListing = await retail.StockItems.GetAsync(result.StockItemId, includeCosts: true, includeSerials: true);
            var resale = await retail.CompletedSaleAsync(RetailMoney.PaidSale(newListing, price));
            Assert.Equal(unitId, Assert.Single(Assert.Single(resale.Items).Components).UnitId);
        }
        finally
        {
            foreach (var attempt in attempts) attempt.Dispose();
        }
    }

    private static async Task<HttpStatusCode> PostAsync(HttpClient client, string path, ReturnRelistRequest request)
    {
        using var response = await TestSignIn.PostJsonAsync(client, path, request);
        return response.StatusCode;
    }
}
