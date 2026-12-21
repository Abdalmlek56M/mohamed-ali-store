using System.Net;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase07ReturnsTests(OwnerBootstrapPostgreSqlFixture fixture) : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly Guid Actor = Guid.NewGuid();

    [Fact]
    public async Task Known_serial_and_code_cannot_be_retried_as_standalone_after_open_or_inspection()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var stock = await retail.ReceiveItemAsync(new ReceiptLine("Returnable unit", "New", 1, 100m, 300m, SerialNumber: "R7_%_9"));
        var order = await retail.CompletedSaleAsync(RetailMoney.PaidSale(stock, 300m));
        var request = new ManualReturnCreateRequest("r7_%_9", null, null, "Customer", null, 300m, "Defective");

        var pending = await retail.Returns.CreateManualReturnAsync(request, Actor, allowStandalone: false);
        Assert.True(pending.IsManual);
        Assert.Equal(order.Id, pending.OrderId);
        Assert.Equal(300m, await retail.BalanceAsync());
        Assert.Equal(409, await StatusAsync(() => retail.Returns.CreateManualReturnAsync(request, Actor)));
        Assert.Equal(409, await StatusAsync(() => retail.Returns.CreateManualReturnAsync(request with { ItemCodeOrSerial = stock.Code }, Actor)));

        await retail.Returns.InspectReturnAsync(pending.Id, new ReturnInspectRequest("Used", null, pending.RowVersion), Actor);
        Assert.Equal(409, await StatusAsync(() => retail.Returns.CreateManualReturnAsync(request, Actor)));
        Assert.Equal(409, await StatusAsync(() => retail.Returns.CreateManualReturnAsync(request with { ItemCodeOrSerial = stock.Code }, Actor)));
        Assert.Equal(409, await StatusAsync(() => retail.Returns.CreateManualReturnAsync(request with { UnitId = Guid.NewGuid() }, Actor)));

        await using var db = database.CreateRetailContext();
        Assert.Equal(pending.Id, (await db.OrderReturns.SingleAsync()).Id);
        Assert.Equal(-300m, (await db.MoneyMovements.SingleAsync(m => m.Source == MoneySource.Refund)).Amount);
    }

    [Fact]
    public async Task Ambiguous_code_requires_selection_and_unknown_legacy_code_can_still_be_returned()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var stock = await retail.ReceiveItemAsync(new ReceiptLine("Two sold units", "New", 2, 100m, 300m));
        var order = await retail.CompletedSaleAsync(Sale([StockLine(stock.Id, 2, 300m)], payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 600m, null)]));
        var request = new ManualReturnCreateRequest(stock.Code, null, null, "Customer", null, 1m, "Return reason");
        Assert.Equal(409, await StatusAsync(() => retail.Returns.CreateManualReturnAsync(request, Actor)));

        var candidate = (await retail.Returns.LookupSoldUnitsAsync(stock.Code)).First();
        var linked = await retail.Returns.CreateManualReturnAsync(request with { UnitId = candidate.UnitId }, Actor, allowStandalone: false);
        Assert.Equal(order.Id, linked.OrderId);
        var unknown = request with { ItemCodeOrSerial = "LEGACY-EXTERNAL-1" };
        Assert.Equal(403, await StatusAsync(() => retail.Returns.CreateManualReturnAsync(unknown, Actor, allowStandalone: false)));
        var standalone = await retail.Returns.CreateManualReturnAsync(unknown, Actor);
        Assert.Null(standalone.OrderId);
        Assert.Null(standalone.UnitId);
        var inspected = await retail.Returns.InspectReturnAsync(standalone.Id, new ReturnInspectRequest("Used", null, standalone.RowVersion), Actor);
        Assert.Equal(ReturnStatus.Inspected, inspected.Status);
        Assert.Equal(409, await StatusAsync(() => retail.Returns.InspectReturnAsync(standalone.Id,
            new ReturnInspectRequest("Used", null, standalone.RowVersion), Actor)));
        Assert.Equal(599m, await retail.BalanceAsync());
    }

    [Fact]
    public async Task Manual_return_links_resale_of_the_unit_even_when_the_resale_order_was_created_first()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var stock = await retail.ReceiveItemAsync(new ReceiptLine("Reused unit", "Used", 1, 100m, 300m));
        var earlyDraft = await retail.PosAsync(Sale([StockLine(stock.Id, salePrice: 400m)]));
        var firstSale = await retail.CompletedSaleAsync(RetailMoney.PaidSale(stock, 300m));
        Assert.NotEqual(earlyDraft.Id, firstSale.Id);
        var firstLine = Assert.Single(firstSale.Items);
        var unitId = Assert.Single(firstLine.Components).UnitId;
        var firstReturn = await retail.Returns.CreateReturnAsync(new ReturnCreateRequest(firstSale.Id, firstLine.Id, unitId, 300m, "Returned"), Actor);
        await retail.Returns.InspectReturnAsync(firstReturn.Id, new ReturnInspectRequest("Used", null, firstReturn.RowVersion), Actor);

        await retail.StatusesAsync(earlyDraft, OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered);
        var secondReturn = await retail.Returns.CreateManualReturnAsync(
            new ManualReturnCreateRequest(stock.Code, unitId, null, null, null, 0m, "Second sale return"), Actor, allowStandalone: false);
        Assert.Equal(earlyDraft.Id, secondReturn.OrderId);
        Assert.Equal(unitId, secondReturn.UnitId);
    }

    [Fact]
    public async Task Concurrent_linked_and_manual_open_and_concurrent_inspection_post_once()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var stock = await retail.ReceiveItemAsync(new ReceiptLine("Concurrent return unit", "New", 1, 100m, 300m));
        var order = await retail.CompletedSaleAsync(RetailMoney.PaidSale(stock, 300m));
        var line = Assert.Single(order.Items);
        var unitId = Assert.Single(line.Components).UnitId;
        var outcomes = await Task.WhenAll(
            StatusAsync(() => retail.Returns.CreateReturnAsync(new ReturnCreateRequest(order.Id, line.Id, unitId, 300m, "Linked"), Actor)),
            StatusAsync(() => retail.Returns.CreateManualReturnAsync(new ManualReturnCreateRequest(stock.Code, null, null, "Customer", null, 300m, "Manual"), Actor)));
        Assert.Equal([200, 409], outcomes.Order());
        var pending = Assert.Single(await retail.Returns.ListReturnsAsync(ReturnStatus.PendingInspection));
        var inspect = new ReturnInspectRequest("Scrap", null, pending.RowVersion);
        var approvals = await Task.WhenAll(
            StatusAsync(() => retail.Returns.InspectReturnAsync(pending.Id, inspect, Actor)),
            StatusAsync(() => retail.Returns.InspectReturnAsync(pending.Id, inspect, Actor)));
        Assert.Equal([200, 409], approvals.Order());

        await using var db = database.CreateRetailContext();
        Assert.Equal(UnitStatus.Scrapped, (await db.Units.SingleAsync(u => u.Id == unitId)).Status);
        Assert.Equal(300m, (await db.Orders.SingleAsync(o => o.Id == order.Id)).RefundedAmount);
        Assert.Equal(-300m, (await db.MoneyMovements.SingleAsync(m => m.Source == MoneySource.Refund)).Amount);
    }

    [Fact]
    public async Task Concurrent_linked_and_manual_opens_reserve_collected_amount_and_rejection_releases_it()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var stock = await retail.ReceiveItemAsync(new ReceiptLine("Discounted lot", "New", 2, 100m, 200m));
        var order = await retail.PosAsync(Sale([StockLine(stock.Id, 2, 200m)], discount: 100m,
            payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 120m, null)]));
        order = await retail.StatusesAsync(order, OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered);
        var choices = await retail.Returns.LookupSoldUnitsAsync(stock.Code);
        Assert.Equal(2, choices.Count);
        Assert.All(choices, choice => Assert.Equal(120m, choice.MaxRefund));
        var orderDetail = await retail.Orders.GetAdminOrderDetailAsync(order.Id, includeSerials: false);
        Assert.All(orderDetail.Units, unit => Assert.Equal(120m, unit.MaxRefund));
        var first = choices[0];
        var second = choices[1];
        Assert.Equal(400, await StatusAsync(() => retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(order.Id, first.OrderItemId, first.UnitId, 120.01m, "Above paid cap"), Actor)));
        var openings = await Task.WhenAll(
            StatusAsync(() => retail.Returns.CreateReturnAsync(
                new ReturnCreateRequest(order.Id, first.OrderItemId, first.UnitId, 80m, "Order return"), Actor)),
            StatusAsync(() => retail.Returns.CreateManualReturnAsync(
                new ManualReturnCreateRequest(null, second.UnitId, null, null, null, 80m, "Counter return"), Actor)));
        Assert.Equal([200, 400], openings.Order());
        var waiting = Assert.Single(await retail.Returns.ListReturnsAsync(ReturnStatus.PendingInspection));
        var unreturned = Assert.Single(await retail.Returns.LookupSoldUnitsAsync(stock.Code), choice => !choice.HasReturn);
        Assert.Equal(40m, unreturned.MaxRefund);
        var detailWhilePending = await retail.Orders.GetAdminOrderDetailAsync(order.Id, includeSerials: false);
        Assert.Equal(40m, Assert.Single(detailWhilePending.Units, unit => !unit.HasReturn).MaxRefund);
        Assert.Equal(0m, detailWhilePending.Order.RefundedAmount);
        Assert.Equal(120m, await retail.BalanceAsync());
        await using (var db = database.CreateRetailContext())
            Assert.Empty(await db.MoneyMovements.Where(m => m.Source == MoneySource.Refund).ToListAsync());

        await retail.Returns.RejectReturnAsync(waiting.Id, new ReturnRejectRequest("Keep sale", waiting.RowVersion), Actor);
        Assert.All(await retail.Returns.LookupSoldUnitsAsync(stock.Code), choice =>
        {
            Assert.False(choice.HasReturn);
            Assert.Equal(120m, choice.MaxRefund);
        });
        Assert.Equal(2, (await retail.Units.ListUnitsAsync(UnitStatus.Sold, null)).Count);
        var accepted = await retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(order.Id, unreturned.OrderItemId, unreturned.UnitId, 120m, "New return"), Actor);
        await retail.Returns.InspectReturnAsync(accepted.Id, new ReturnInspectRequest("Used", null, accepted.RowVersion), Actor);
        var remaining = Assert.Single(await retail.Returns.LookupSoldUnitsAsync(stock.Code), choice => !choice.HasReturn);
        Assert.Equal(0m, remaining.MaxRefund);
        Assert.Equal(0m, await retail.BalanceAsync());
    }

    [Fact]
    public async Task Fully_returned_delivered_order_is_excluded_only_from_profit()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 10, 12, 0, 0, TimeSpan.Zero));
        var retail = database.CreateRetailServices(clock);
        await retail.FundAsync(500m);
        var stock = await retail.ReceiveItemAsync(new ReceiptLine("Report return units", "New", 5, 100m, 200m));

        Task<OrderView> PlaceAsync(int quantity, decimal paid) => retail.PosAsync(Sale([StockLine(stock.Id, quantity, 200m)],
            payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, paid, null)]));
        async Task InspectAsync(OrderView order, int index, decimal amount)
        {
            var line = Assert.Single(order.Items);
            var pending = await retail.Returns.CreateReturnAsync(
                new ReturnCreateRequest(order.Id, line.Id, line.Components[index].UnitId, amount, "Customer return"), Actor);
            await retail.Returns.InspectReturnAsync(pending.Id, new ReturnInspectRequest("New", null, pending.RowVersion), Actor);
        }

        var fullyReturned = await retail.StatusesAsync(await PlaceAsync(2, 400m),
            OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered);
        var partiallyReturned = await retail.StatusesAsync(await PlaceAsync(2, 200m),
            OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered);
        var completed = await retail.CompletedSaleAsync(RetailMoney.PaidSale(stock, 200m));

        await InspectAsync(fullyReturned, 0, 200m);
        var day1 = new DateOnly(2026, 12, 10);
        Assert.Equal(200m, (await retail.Reports.BuildReportAsync(day1, day1)).Refunds);
        clock.Advance(TimeSpan.FromDays(1));
        await InspectAsync(fullyReturned, 1, 200m);
        await InspectAsync(partiallyReturned, 0, 200m);
        await InspectAsync(completed, 0, 200m);
        var independent = await retail.Returns.CreateManualReturnAsync(
            new ManualReturnCreateRequest(null, null, "Legacy item", "Legacy customer", null, 50m, "Customer return"), Actor);
        await retail.Returns.InspectReturnAsync(independent.Id, new ReturnInspectRequest("New", null, independent.RowVersion), Actor);

        var fullyReturnedOrder = (await retail.Orders.GetAdminOrderDetailAsync(fullyReturned.Id, false)).Order;
        Assert.Equal((OrderStatus.Delivered, PaymentStatus.Refunded, 400m),
            (fullyReturnedOrder.Status, fullyReturnedOrder.PaymentStatus, fullyReturnedOrder.RefundedAmount));
        Assert.Equal(0m, (await retail.Reports.BuildReportAsync(day1, day1)).Refunds);
        var day2 = day1.AddDays(1);
        var report = await retail.Reports.BuildReportAsync(day1, day2);
        Assert.Equal((1, 200m, 450m, -100m), (report.CompletedOrders, report.GrossSales, report.Refunds, report.CostOfGoods));
        var dashboard = await retail.Dashboard.BuildAsync(day1, day2, BusinessZone);
        Assert.Equal((1, 200m, -150m), (dashboard.Current.Orders, dashboard.Current.GrossSales, dashboard.Current.NetProfit));
        Assert.Equal(new DashboardDay(day1, 200m, 100m), dashboard.Days.Single(day => day.Date == day1));
        Assert.Equal(new DashboardDay(day2, 0m, -250m), dashboard.Days.Single(day => day.Date == day2));
        Assert.Equal(450m, await retail.BalanceAsync());
        await using var db = database.CreateRetailContext();
        Assert.Equal(-850m, await db.MoneyMovements.Where(entry => entry.Source == MoneySource.Refund).SumAsync(entry => entry.Amount));
    }

    [Fact]
    public async Task Inspection_before_completion_prevents_partner_earnings_only_for_that_returned_sale()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var partner = await retail.CreateAsync("Return test partner", 10m);
        var stock = await retail.ReceiveItemAsync(new ReceiptLine("Financed lot", "New", 2, 100m, 300m, PartnerId: partner.Id));
        var order = await retail.PosAsync(Sale([StockLine(stock.Id, 2, 300m)], payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 600m, null)]));
        order = await retail.StatusesAsync(order, OrderStatus.Confirmed, OrderStatus.Preparing, OrderStatus.Delivered);
        var line = Assert.Single(order.Items);
        var returnedUnit = line.Components[0].UnitId;
        var keptUnit = line.Components[1].UnitId;
        var pending = await retail.Returns.CreateReturnAsync(new ReturnCreateRequest(order.Id, line.Id, returnedUnit, 300m, "Partial return"), Actor);
        await retail.Returns.InspectReturnAsync(pending.Id, new ReturnInspectRequest("New", null, pending.RowVersion), Actor);
        var changed = (await retail.Orders.GetAdminOrderDetailAsync(order.Id, includeSerials: false)).Order;
        await retail.OrderStatus.CompleteOrderAsync(order.Id, new CompleteOrderRequest(changed.RowVersion, null), Actor);

        var firstEarning = Assert.Single(await retail.PartnerLedger.ListEarningsAsync(partner.Id));
        Assert.Equal(keptUnit, firstEarning.UnitId);
        Assert.Equal(20m, firstEarning.Amount);

        var resale = await retail.CompletedSaleAsync(RetailMoney.PaidSale(stock, 400m));
        var resaleEarning = Assert.Single(await retail.PartnerLedger.ListEarningsAsync(partner.Id), earning => earning.OrderId == resale.Id);
        Assert.Equal(returnedUnit, resaleEarning.UnitId);
        Assert.Equal(30m, resaleEarning.Amount);
    }

    [Fact]
    public async Task Http_positive_refund_requires_both_finance_permissions_explicit_account_and_fresh_step_up()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var account = await retail.FundAsync(400m);
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        const string clerkEmail = "p07-return-clerk@example.test";
        const string noVaultEmail = "p07-return-no-vault@example.test";
        const string noDisburseEmail = "p07-return-no-disburse@example.test";
        const string processorEmail = "p07-return-processor@example.test";
        await AdminApiFactory.StaffAsync(database, clerkEmail, "Sales.ProcessReturn");
        await AdminApiFactory.StaffAsync(database, noVaultEmail, "Sales.ProcessReturn", "Finance.Disburse");
        await AdminApiFactory.StaffAsync(database, noDisburseEmail, "Sales.ProcessReturn", "Finance.ViewVaults");
        await AdminApiFactory.StaffAsync(database, processorEmail, "Sales.ProcessReturn", "Finance.ViewVaults", "Finance.Disburse");
        using var clerk = await AdminApiFactory.SignedInAsync(factory, clerkEmail);
        using var noVault = await AdminApiFactory.SignedInAsync(factory, noVaultEmail);
        using var noDisburse = await AdminApiFactory.SignedInAsync(factory, noDisburseEmail);
        using var processor = await AdminApiFactory.SignedInAsync(factory, processorEmail);
        var request = new ManualReturnCreateRequest(null, null, "Legacy unit", "Customer", null, 100m, "Defective");
        var pending = await retail.Returns.CreateManualReturnAsync(request, Actor);
        var url = $"/api/v1/admin/retail/returns/{pending.Id}/inspect";
        var inspect = new ReturnInspectRequest("Used", null, pending.RowVersion, account.Id);

        foreach (var client in new[] { clerk, noVault, noDisburse })
        {
            using var forbidden = await TestSignIn.PostJsonAsync(client, url, inspect);
            Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        }
        using var noAccount = await TestSignIn.PostJsonAsync(processor, url, inspect with { RefundAccountId = null });
        Assert.Equal(HttpStatusCode.BadRequest, noAccount.StatusCode);
        using var noCode = await TestSignIn.PostJsonAsync(processor, url, inspect);
        Assert.Equal(HttpStatusCode.Forbidden, noCode.StatusCode);
        Assert.Contains("stepUpCode", await noCode.Content.ReadAsStringAsync());
        Assert.Equal(400m, await retail.BalanceAsync());

        var code = await AdminApiFactory.StepUpAsync(processor, factory, processorEmail);
        using var approved = await TestSignIn.PostJsonAsync(processor, url, inspect, code);
        Assert.Equal(HttpStatusCode.OK, approved.StatusCode);
        var second = await retail.Returns.CreateManualReturnAsync(request with { ItemName = "Another legacy unit" }, Actor);
        using var usedCode = await TestSignIn.PostJsonAsync(processor, $"/api/v1/admin/retail/returns/{second.Id}/inspect", inspect with { RowVersion = second.RowVersion }, code);
        Assert.Equal(HttpStatusCode.Forbidden, usedCode.StatusCode);
        var zero = await retail.Returns.CreateManualReturnAsync(request with { RefundAmount = 0m }, Actor);
        using var noMoney = await TestSignIn.PostJsonAsync(clerk, $"/api/v1/admin/retail/returns/{zero.Id}/inspect",
            new ReturnInspectRequest("Used", null, zero.RowVersion));
        Assert.Equal(HttpStatusCode.OK, noMoney.StatusCode);

        await using var db = database.CreateRetailContext();
        var refund = await db.MoneyMovements.SingleAsync(m => m.Source == MoneySource.Refund);
        Assert.Equal(account.Id, refund.AccountId);
        Assert.Equal(-100m, refund.Amount);
    }

    [Theory]
    [InlineData("Used")]
    [InlineData("Open Box")]
    public async Task New_unit_downgrade_stays_owned_at_cost_but_cannot_be_sold(string condition)
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var stock = await retail.PublishedItemAsync("Held for stock review", 1, 300m, cost: 110m);
        var order = await retail.CompletedSaleAsync(RetailMoney.PaidSale(stock, 300m));
        var line = Assert.Single(order.Items);
        var unitId = Assert.Single(line.Components).UnitId;
        var pending = await retail.Returns.CreateReturnAsync(new ReturnCreateRequest(order.Id, line.Id, unitId, 300m, "Returned after opening"), Actor);
        await retail.Returns.InspectReturnAsync(pending.Id, new ReturnInspectRequest(condition, null, pending.RowVersion), Actor);

        var heldItem = await retail.StockItems.GetAsync(stock.Id, includeCosts: true, includeSerials: true);
        Assert.Equal(0, heldItem.AvailableCount);
        Assert.Equal(StockCondition.New, heldItem.Condition);
        var unit = Assert.Single(await retail.Units.ListUnitsAsync(UnitStatus.AwaitingStockReview, null));
        Assert.Equal(unitId, unit.Id);
        Assert.Equal(condition, unit.InspectionCondition);
        Assert.Equal(409, await StatusAsync(() => retail.PosAsync(Sale([StockLine(stock.Id)], confirm: true))));
        var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(TimeProvider.System.GetUtcNow(), BusinessZone).Date);
        var dashboard = await retail.Dashboard.BuildAsync(day.AddDays(-1), day.AddDays(1), BusinessZone);
        Assert.Equal(110m, dashboard.Snapshot.StockValueAtCost);
        Assert.Equal(0m, (await retail.Reports.BuildReportAsync(day.AddDays(-1), day.AddDays(1))).CostOfGoods);
    }

    [Fact]
    public async Task Oversize_return_text_and_unrepresentable_refund_are_validation_errors()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var request = new ManualReturnCreateRequest(null, null, "Legacy item", "Customer", null, 0m, "Reason");
        var oversized = new string('x', 501);
        Assert.Equal(400, await StatusAsync(() => retail.Returns.CreateManualReturnAsync(request with { Reason = oversized }, Actor)));
        Assert.Equal(400, await StatusAsync(() => retail.Returns.CreateManualReturnAsync(request with { RefundAmount = decimal.MaxValue }, Actor)));
        var opened = await retail.Returns.CreateManualReturnAsync(request, Actor);
        Assert.Equal(400, await StatusAsync(() => retail.Returns.InspectReturnAsync(opened.Id, new ReturnInspectRequest("Used", oversized, opened.RowVersion), Actor)));
        Assert.Equal(400, await StatusAsync(() => retail.Returns.RejectReturnAsync(opened.Id, new ReturnRejectRequest(oversized, opened.RowVersion), Actor)));
        Assert.Single(await retail.Returns.ListReturnsAsync(ReturnStatus.PendingInspection));
    }

    private static async Task<int> StatusAsync(Func<Task> run)
    {
        try
        {
            await run();
            return 200;
        }
        catch (RetailException exception)
        {
            return exception.StatusCode;
        }
    }
}
