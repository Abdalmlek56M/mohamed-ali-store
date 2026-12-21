using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailReceipts;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 7 — End-to-end business rules, financial & inventory reconciliation, concurrency, and cross-module failure tests
/// against PostgreSQL 17. Covers the full unit lifecycle, partial/manual/supplier returns, stocktake variance invariants,
/// payroll/recurring sync, atomic last-unit reservation, vault overdraft locking, and excluded-from-stock-value units.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class BusinessReconciliationPostgreSqlTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly Guid Actor = Guid.NewGuid();

    private static IDbContextFactory<T> Factory<T>(OwnerBootstrapDatabase database) where T : DbContext =>
        new SimpleContextFactory<T>(database.ConnectionString);

    private sealed class SimpleContextFactory<T>(string connectionString) : IDbContextFactory<T> where T : DbContext
    {
        public T CreateDbContext() =>
            (T)Activator.CreateInstance(typeof(T), new DbContextOptionsBuilder<T>().UseNpgsql(connectionString).Options)!;
    }

    [Fact]
    public async Task A14_purchase_sale_partial_return_and_overhead_reconcile_to_the_delivery_example()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 10, 5, 10, 0, 0, TimeSpan.Zero));
        var day = new DateOnly(2026, 10, 5);
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(clock);
        var factory = Factory<PurchasingDbContext>(database);
        var purchases = new PurchaseService(factory, clock, BusinessZone);
        var receiver = new PurchaseReceiptTesting(database, purchases, retail).Create();
        var seller = await new SellerService(factory, clock).CreateAsync(
            new SellerRequest(SellerKind.Company, "A14", "01011112222", null, null, null, null, null));
        await retail.FundAsync(10_000m, MoneyAccountKind.Cash);
        var draft = await purchases.CreateAsync(new PurchaseRequest(
            seller.Id, PurchaseKind.Parts, false, null, day, null, SellerPaymentMethod.Cash,
            10_000m, 0m, null, [new PurchaseLineRequest("NVMe 1TB", StockCondition.New, 10, 1000m, 1500m)],
            PayFromCash: true), Actor);
        var received = await receiver.ReceiveAsync(draft.Id, Actor);
        Assert.Equal((10_000m, 0m), (received.Purchase.Total, received.Purchase.Remaining));
        Assert.Equal(0m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        var item = Assert.Single(received.Items.Items);
        var sale = await retail.PosAsync(Sale([StockLine(item.Id, 4, 1500m)], confirm: true,
            payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 6000m)]));
        var delivered = await retail.StatusesAsync(sale, OrderStatus.Preparing, OrderStatus.Delivered);
        var completed = await retail.OrderStatus.CompleteOrderAsync(delivered.Id,
            new CompleteOrderRequest(delivered.RowVersion, "complete"), Actor);
        var line = Assert.Single(completed.Items);
        var unit = line.Components.First().UnitId;
        var ret = await retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(completed.Id, line.Id, unit, 1500m, "Unopened"), Actor);
        await retail.Returns.InspectReturnAsync(ret.Id, new ReturnInspectRequest("New", null, ret.RowVersion), Actor);
        Assert.Equal(4500m, await retail.BalanceAsync(MoneyAccountKind.Cash));
        await retail.Expenses.CreateExpenseAsync(new ExpenseCreateRequest(
            day, 300m, "إيجار", ExpenseClassification.GeneralOverhead, "A14", null, null), Actor);

        var report = await retail.Reports.BuildReportAsync(day, day);
        Assert.Equal((6000m, 1500m, 3000m, 1200m),
            (report.GrossSales, report.Refunds, report.CostOfGoods, report.StoreNetResult));
        Assert.Equal(4200m, await retail.BalanceAsync(MoneyAccountKind.Cash));
        var available = await retail.Units.ListUnitsAsync(UnitStatus.Available, null);
        Assert.Equal(7, available.Count);
        Assert.Contains(available, x => x.Id == unit);
        var dashboard = await retail.Dashboard.BuildAsync(day, day, BusinessZone);
        Assert.Equal((7000m, 1200m), (dashboard.Snapshot.StockValueAtCost, dashboard.Current.NetProfit));
    }

    [Fact]
    public async Task Full_unit_lifecycle_reconciles_vaults_stock_warranties_partners_reports_and_dashboard_across_months()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 10, 5, 10, 0, 0, TimeSpan.Zero));
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(clock);
        var purchasingFactory = Factory<PurchasingDbContext>(database);
        var sellers = new SellerService(purchasingFactory, clock);
        var purchases = new PurchaseService(purchasingFactory, clock, BusinessZone);
        var receiptTesting = new PurchaseReceiptTesting(database, purchases, retail);
        var receiver = receiptTesting.Create();
        var warrantyLabel = (await WarrantyChoice.LoadOptionsAsync(receiptTesting.Settings, CancellationToken.None)).First(o => o.Months is > 0).Label;

        // Seed initial cash vault balance = 10,000 EGP
        await retail.FundAsync(10_000m, MoneyAccountKind.Cash);
        var partner = await retail.CreateAsync("Financer", 25m);

        // 1. Purchase & Receive 2 units (Unit 1 financed by partner cost 2000, Unit 2 store-owned cost 1000)
        // Total = 3000, Paid upfront = 1800 from Cash, Remaining = 1200
        var seller = await sellers.CreateAsync(new SellerRequest(SellerKind.Company, "El-Nour Dist", "01011112222", null, null, null, null, null));
        var draft = await purchases.CreateAsync(new PurchaseRequest(
            SellerId: seller.Id,
            Kind: PurchaseKind.Parts,
            KeepAsBuild: false,
            BuildName: null,
            PurchaseDate: new DateOnly(2026, 10, 5),
            Notes: null,
            PaymentMethod: SellerPaymentMethod.Cash,
            PaidAmount: 1800m,
            TradeInValue: 0m,
            TradeInNote: null,
            Lines:
            [
                new PurchaseLineRequest("RTX 4060", StockCondition.New, 1, 2000m, 3000m, SerialNumber: "SN-GPU-001", PartnerPercent: 25m, WarrantyLabel: warrantyLabel, PartnerId: partner.Id),
                new PurchaseLineRequest("NVMe 1TB", StockCondition.New, 1, 1000m, 1600m, SerialNumber: "SN-SSD-001", WarrantyLabel: warrantyLabel)
            ],
            PayFromCash: true), Actor);

        var received = await receiver.ReceiveAsync(draft.Id, Actor);
        Assert.Equal(PurchaseStatus.Received, received.Purchase.Status);
        Assert.Equal((3000m, 1800m, 1200m), (received.Purchase.Total, received.Purchase.PaidAmount, received.Purchase.Remaining));
        Assert.Equal(8_200m, await retail.BalanceAsync(MoneyAccountKind.Cash)); // 10,000 - 1,800
        var snapAfterReceive = (await retail.Dashboard.BuildAsync(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31), BusinessZone)).Snapshot;
        Assert.Equal(3_000m, snapAfterReceive.StockValueAtCost);

        // 2. Sell both units on Oct 10 with 200 EGP order discount (total = 4400) split Cash 2400 + InstaPay 2000
        clock.Advance(TimeSpan.FromDays(5)); // 2026-10-10
        var gpuItem = received.Items.Items.Single(i => i.ModelName == "RTX 4060");
        var ssdItem = received.Items.Items.Single(i => i.ModelName == "NVMe 1TB");
        var sale = await retail.PosAsync(Sale(
            [StockLine(gpuItem.Id, 1, 3000m), StockLine(ssdItem.Id, 1, 1600m)],
            confirm: true,
            discount: 200m,
            payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 2400m), new PosPaymentRequest(OrderPaymentMethod.InstaPay, 2000m)])
            with { LeadSource = "Facebook", Usage = "Gaming" });
        Assert.Equal(4400m, sale.Total);
        Assert.Equal(PaymentStatus.Paid, sale.PaymentStatus);

        var delivered = await retail.StatusesAsync(sale, OrderStatus.Preparing, OrderStatus.Delivered);
        var completed = await retail.OrderStatus.CompleteOrderAsync(delivered.Id, new CompleteOrderRequest(delivered.RowVersion, "complete"), Actor);

        // Vaults: Cash = 8200 + 2400 = 10600; InstaPay = 2000; StockValueAtCost = 0
        Assert.Equal(10_600m, await retail.BalanceAsync(MoneyAccountKind.Cash));
        Assert.Equal(2_000m, await retail.BalanceAsync(MoneyAccountKind.InstaPay));

        // Warranties issued for both units
        var retailFactory = Factory<RetailDbContext>(database);
        await using (var wdb = await retailFactory.CreateDbContextAsync())
        {
            var warrantiesBefore = await wdb.Warranties.AsNoTracking().ToListAsync();
            Assert.Equal(2, warrantiesBefore.Count);
            Assert.All(warrantiesBefore, w => Assert.Null(w.VoidedAtUtc));
        }

        // October KPI & Dashboard check before return
        var octBefore = await retail.Dashboard.BuildAsync(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31), BusinessZone);
        Assert.Equal(4400m, octBefore.Current.GrossSales);
        Assert.Equal(1, octBefore.Current.Orders);
        Assert.Equal(0m, octBefore.Snapshot.StockValueAtCost);
        var expectedPartnerShare = Assert.Single(Assert.IsAssignableFrom<IReadOnlyList<DashboardPartnerProfit>>(octBefore.PartnerProfitsThisMonth)).Earned;
        Assert.True(expectedPartnerShare > 0m);

        // 3. In NOVEMBER (2026-11-05), partially return the financed GPU (Open Box -> held for stock review)
        clock.Advance(TimeSpan.FromDays(26)); // 2026-11-05
        var gpuLine = completed.Items.Single(i => i.StockItemId == gpuItem.Id);
        var gpuUnitId = gpuLine.Components.Single().UnitId;
        var gpuNet = decimal.Round(gpuLine.LineTotal - gpuLine.DiscountAmount, 2);
        var ret = await retail.Returns.CreateReturnAsync(new ReturnCreateRequest(completed.Id, gpuLine.Id, gpuUnitId, gpuNet, "Customer swap"), Actor);
        await retail.Returns.InspectReturnAsync(ret.Id, new ReturnInspectRequest("Open Box", "Mint", ret.RowVersion), Actor);
        Assert.Contains(await retail.Units.ListUnitsAsync(UnitStatus.AwaitingStockReview, null), unit => unit.Id == gpuUnitId);

        // Vault reconciled: Cash dropped by exact gpuNet; InstaPay untouched
        Assert.Equal(decimal.Round(10_600m - gpuNet, 2), await retail.BalanceAsync(MoneyAccountKind.Cash));
        Assert.Equal(2_000m, await retail.BalanceAsync(MoneyAccountKind.InstaPay));

        // Warranty for GPU is Void; SSD warranty remains Active
        await using (var wdb = await retailFactory.CreateDbContextAsync())
        {
            var warrantiesAfter = await wdb.Warranties.AsNoTracking().ToListAsync();
            Assert.NotNull(warrantiesAfter.Single(w => w.UnitId == gpuUnitId).VoidedAtUtc);
            Assert.Null(warrantiesAfter.Single(w => w.UnitId != gpuUnitId).VoidedAtUtc);
        }

        // Reversed partner earning MUST be excluded from BOTH BusinessReport.PartnerAccrued AND Dashboard.PartnerProfitsThisMonth!
        var octReportAfter = await retail.Reports.BuildReportAsync(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31));
        Assert.Equal(0m, octReportAfter.PartnerAccrued);
        Assert.Equal(4400m, octReportAfter.GrossSales); // October order stays in October despite November return mutating UpdatedAtUtc!
        Assert.Equal(1, octReportAfter.CompletedOrders);
        var octoberCosts = await retail.Expenses.ExpenseSummaryAsync(new(2026, 10, 1), new(2026, 10, 31));
        var novemberCosts = await retail.Expenses.ExpenseSummaryAsync(new(2026, 11, 1), new(2026, 11, 30));
        Assert.Equal((octReportAfter.GrossSales, 0m), (octoberCosts.GrossSales, novemberCosts.GrossSales));

        // Dashboard October breakdowns & chart STILL show the order in October (immutable completion time!)
        var octDashAfter = await retail.Dashboard.BuildAsync(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31), BusinessZone);
        Assert.Equal(4400m, octDashAfter.Current.GrossSales);
        Assert.Equal(1400m, octDashAfter.Current.NetProfit); // 4400 - 3000 COGS - 0 reversed partner share
        Assert.Equal(4400m, octDashAfter.Days.Single(d => d.Date == new DateOnly(2026, 10, 10)).GrossSales);
        Assert.Equal(4400m, octDashAfter.LeadSources.Single(s => s.Label == "Facebook").Sales);
        Assert.Equal(2_000m, octDashAfter.Snapshot.StockValueAtCost); // GPU held for review remains in owned stock value.

        // Dashboard November shows 0 completed orders (never polluted by Oct order's mutated UpdatedAtUtc!)
        var novReport = await retail.Reports.BuildReportAsync(new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 30));
        Assert.Equal(0, novReport.CompletedOrders);
        Assert.Equal(gpuNet, novReport.Refunds);
        Assert.Equal(-2000m, novReport.CostOfGoods); // Restocked cost credited back
        Assert.Equal(decimal.Round(-gpuNet + 2000m, 2), novReport.StoreNetResult);

        var novDash = await retail.Dashboard.BuildAsync(new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 30), BusinessZone);
        Assert.Equal(0, novDash.Current.Orders);
        Assert.Equal(new DashboardDay(new DateOnly(2026, 11, 5), 0m, novReport.NetItemProfit),
            novDash.Days.Single(day => day.Date == new DateOnly(2026, 11, 5)));
        Assert.Empty(novDash.LeadSources);
        Assert.Empty(Assert.IsAssignableFrom<IReadOnlyList<DashboardPartnerProfit>>(novDash.PartnerProfitsThisMonth));
    }

    [Fact]
    public async Task Rejected_return_and_restocked_resale_report_accurate_already_returned_flags()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 10, 12, 12, 0, 0, TimeSpan.Zero));
        var retail = (await fixture.CreateDatabaseAsync()).CreateRetailServices(clock);
        await retail.FundAsync(5_000m, MoneyAccountKind.Cash);

        var item = await retail.ReceiveItemAsync(new ReceiptLine("Ryzen 5 5600", "Used", 1, 3000m, 4500m, SerialNumber: "SN-CPU-5600"));
        var order1 = await retail.CompletedSaleAsync(RetailMoney.PaidSale(item, 4500m));
        var line1 = order1.Items.Single();
        var unitId = line1.Components.Single().UnitId;

        // Open and Reject return -> HasReturn must revert to false in both detail & lookup
        var rejected = await retail.Returns.CreateReturnAsync(new ReturnCreateRequest(order1.Id, line1.Id, unitId, 4500m, "Missing box"), Actor);
        await retail.Returns.RejectReturnAsync(rejected.Id, new ReturnRejectRequest("No box", rejected.RowVersion), Actor);

        var detailAfterReject = await retail.Orders.GetAdminOrderDetailAsync(order1.Id, includeSerials: true);
        Assert.False(detailAfterReject.Units.Single().HasReturn);
        var lookupAfterReject = await retail.Returns.LookupSoldUnitsAsync("SN-CPU-5600", includeContact: true, includeSerials: true);
        Assert.False(lookupAfterReject.Single().HasReturn);

        // Re-open return and inspect as Used -> unit restocked to Available
        var approved = await retail.Returns.CreateReturnAsync(new ReturnCreateRequest(order1.Id, line1.Id, unitId, 4500m, "Box brought"), Actor);
        await retail.Returns.InspectReturnAsync(approved.Id, new ReturnInspectRequest("Used", "Good", approved.RowVersion), Actor);

        // Resell the SAME physical unit in Order 2
        clock.Advance(TimeSpan.FromDays(1));
        var order2 = await retail.CompletedSaleAsync(RetailMoney.PaidSale(item, 4400m));
        var lookupResold = await retail.Returns.LookupSoldUnitsAsync("SN-CPU-5600", includeContact: true, includeSerials: true);

        Assert.Equal(2, lookupResold.Count);
        Assert.True(lookupResold.Single(c => c.OrderId == order1.Id).HasReturn);
        Assert.False(lookupResold.Single(c => c.OrderId == order2.Id).HasReturn);
    }

    [Fact]
    public async Task Supplier_returns_reconcile_vaults_and_purchase_balance_and_serialize_concurrent_deductions()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 10, 15, 10, 0, 0, TimeSpan.Zero));
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(clock);
        var purchasingFactory = Factory<PurchasingDbContext>(database);
        var retailFactory = Factory<RetailDbContext>(database);
        var sellers = new SellerService(purchasingFactory, clock);
        var purchases = new PurchaseService(purchasingFactory, clock, BusinessZone);
        var credits = new SupplierCreditService(purchasingFactory, clock, BusinessZone);
        var receiver = new PurchaseReceiptTesting(database, purchases, retail).Create();
        var supplierReturns = new SupplierReturnService(retailFactory, clock, BusinessZone);
        var coordinator = new SupplierReturnCoordinator(sellers, purchases, supplierReturns, credits);

        await retail.FundAsync(10_000m, MoneyAccountKind.Cash);
        var seller = await sellers.CreateAsync(new SellerRequest(SellerKind.Company, "Delta Tech", "01022223333", null, null, null, null, null));

        // Purchase 3 units @ 1000 each = 3000; pay 1500 upfront, Remaining = 1500
        var draft = await purchases.CreateAsync(new PurchaseRequest(
            SellerId: seller.Id,
            Kind: PurchaseKind.Parts,
            KeepAsBuild: false,
            BuildName: null,
            PurchaseDate: new DateOnly(2026, 10, 15),
            Notes: null,
            PaymentMethod: SellerPaymentMethod.Cash,
            PaidAmount: 1500m,
            TradeInValue: 0m,
            TradeInNote: null,
            Lines: [new PurchaseLineRequest("PSU 650W", StockCondition.New, 3, 1000m, 1600m)],
            PayFromCash: true), Actor);
        var received = await receiver.ReceiveAsync(draft.Id, Actor);
        var units = received.Items.Items.Single().Units;
        Assert.Equal(3, units.Count);
        Assert.Equal(8_500m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        // 1. RefundToAccount for unit[0] (1000 EGP) -> Cash rises to 9500, Remaining stays 1500
        await coordinator.CreateAsync(new SupplierReturnCreateRequest(
            seller.Id, draft.Id, units[0].Id, null, null, null, ReturnCategory.Damaged,
            SupplierReturnSettlement.RefundToAccount, 1000m, null, "Dead fan", null), Actor);
        Assert.Equal(9_500m, await retail.BalanceAsync(MoneyAccountKind.Cash));
        Assert.Equal(1_500m, (await purchases.GetAsync(draft.Id)).Remaining);

        // 2. Concurrent DeductFromOwed for unit[1] (1000 EGP) AND unit[2] (1000 EGP) when only 1500 Remaining:
        // Exactly ONE must succeed (Remaining -> 500) and the other must fail and compensate its unit back to Available!
        var req1 = new SupplierReturnCreateRequest(seller.Id, draft.Id, units[1].Id, null, null, null, ReturnCategory.Damaged,
            SupplierReturnSettlement.DeductFromOwed, 1000m, null, "Coil whine 1", null);
        var req2 = new SupplierReturnCreateRequest(seller.Id, draft.Id, units[2].Id, null, null, null, ReturnCategory.Damaged,
            SupplierReturnSettlement.DeductFromOwed, 1000m, null, "Coil whine 2", null);

        var outcomes = await Task.WhenAll(
            TryAsync(() => coordinator.CreateAsync(req1, Actor)),
            TryAsync(() => coordinator.CreateAsync(req2, Actor)));

        Assert.Equal(1, outcomes.Count(ok => ok));
        Assert.Equal(1, outcomes.Count(ok => !ok));
        Assert.Equal(500m, (await purchases.GetAsync(draft.Id)).Remaining);

        // Exactly 1 of unit[1], unit[2] is Returned and the other was compensated back to Available!
        await using var verifyDb = await retailFactory.CreateDbContextAsync();
        var statuses = await verifyDb.Units.AsNoTracking()
            .Where(u => u.Id == units[1].Id || u.Id == units[2].Id)
            .Select(u => u.Status).ToListAsync();
        Assert.Contains(UnitStatus.Returned, statuses);
        Assert.Contains(UnitStatus.Available, statuses);
        Assert.Equal(2, await verifyDb.SupplierReturns.CountAsync()); // 1 RefundToAccount + 1 surviving DeductFromOwed
    }

    [Fact]
    public async Task Stocktake_reconciliation_holds_expected_equals_matched_plus_missing_even_when_scanned_unit_sells_mid_session()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 10, 20, 10, 0, 0, TimeSpan.Zero));
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(clock);
        var stocktake = new StocktakeService(Factory<RetailDbContext>(database), clock, BusinessZone);

        var item = await retail.ReceiveItemAsync(new ReceiptLine("DDR4 16GB", "New", 3, 1000m, 1500m));
        var session = await stocktake.CreateAsync(new StocktakeCreateRequest("Oct Count", null), Actor);
        Assert.Equal((3, 0, 3), (session.ExpectedCount, session.MatchedCount, session.MissingCount));

        // Scan unit 0
        var unit0 = item.Units[0];
        var scan1 = await stocktake.ScanAsync(session.Id, new StocktakeScanRequest(null, unit0.Id), Actor, includeSerials: true);
        Assert.Equal((3, 1, 2), (scan1.ExpectedCount, scan1.MatchedCount, scan1.MissingCount));

        // Sell unit 0 while the stocktake session is STILL OPEN!
        await retail.PosAsync(Sale([StockLine(item.Id, 1, 1500m)], confirm: true, payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 1500m)]));

        // Live detail & list must strictly preserve Expected == Matched + Missing (2 == 0 + 2)
        var liveDetail = await stocktake.GetDetailAsync(session.Id, includeCosts: true, includeSerials: true);
        Assert.Equal(2, liveDetail.Session.ExpectedCount);
        Assert.Equal(0, liveDetail.Session.MatchedCount);
        Assert.Equal(2, liveDetail.Session.MissingCount);
        Assert.Equal(liveDetail.Session.MissingCount, liveDetail.MissingUnits.Count);

        var listSummary = (await stocktake.ListAsync()).Single(s => s.Id == session.Id);
        Assert.Equal(listSummary.ExpectedCount, listSummary.MatchedCount + listSummary.MissingCount);

        // Scan one remaining available unit, then close session
        var remainingUnit = liveDetail.MissingUnits[0];
        await stocktake.ScanAsync(session.Id, new StocktakeScanRequest(null, remainingUnit.UnitId), Actor, includeSerials: true);
        var closed = await stocktake.CompleteAsync(session.Id, new StocktakeCompleteRequest("Count finished", liveDetail.Session.RowVersion), Actor);
        Assert.Equal(2, closed.ExpectedCount);
        Assert.Equal(1, closed.MatchedCount);
        Assert.Equal(1, closed.MissingCount);
        Assert.Equal(closed.ExpectedCount, closed.MatchedCount + closed.MissingCount);
    }

    [Fact]
    public async Task Payroll_manual_payment_and_recurring_auto_post_never_double_charge_the_same_month()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 10, 10, 10, 0, 0, TimeSpan.Zero));
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(clock);
        var payroll = new StaffPayrollService(Factory<RetailDbContext>(database), clock);
        var staffA = Guid.NewGuid();
        var staffB = Guid.NewGuid();
        var salaryAccount = await retail.FundAsync(20_000m, MoneyAccountKind.Cash);

        // Staff A: AutoPostMonthly on day 15 -> paid MANUALLY early on Oct 10
        await payroll.UpsertSalaryAsync(staffA, new StaffSalaryUpsertRequest(
            StaffName: "Ahmed", JobTitle: "Cashier", BaseMonthlySalary: 4000m, PayDayOfMonth: 15,
            DefaultMoneyAccountId: salaryAccount.Id, AutoPostMonthly: true, HiredAt: null, Notes: null, IsActive: true), Actor, BusinessZone);
        await payroll.PaySalaryAsync(staffA, new StaffPayrollPayRequest(
            StaffName: "Ahmed", PayrollMonth: new DateOnly(2026, 10, 1), BaseAmount: 4000m, BonusAmount: 0m,
            DeductionAmount: 0m, MoneyAccountId: salaryAccount.Id, Note: "Early Oct pay"), Actor, BusinessZone);
        Assert.Equal(16_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        // Staff B: AutoPostMonthly on day 15 -> let recurring job post automatically on Oct 15
        await payroll.UpsertSalaryAsync(staffB, new StaffSalaryUpsertRequest(
            StaffName: "Omar", JobTitle: "Tech", BaseMonthlySalary: 5000m, PayDayOfMonth: 15,
            DefaultMoneyAccountId: salaryAccount.Id, AutoPostMonthly: true, HiredAt: null, Notes: null, IsActive: true), Actor, BusinessZone);
        clock.Advance(TimeSpan.FromDays(5)); // Oct 15
        var posted = await retail.Recurring.PostDueAsync(BusinessZone);

        // ONLY Staff B should post (1 posted, 0 blocked); Staff A was already paid manually!
        Assert.Equal((1, 0), (posted.Posted, posted.Blocked));
        Assert.Equal(11_000m, await retail.BalanceAsync(MoneyAccountKind.Cash)); // 20000 - 4000 - 5000

        // Trying to manually pay Staff B for Oct AFTER recurring auto-post MUST fail with 409 Conflict
        var dup = await Assert.ThrowsAsync<RetailException>(() =>
            payroll.PaySalaryAsync(staffB, new StaffPayrollPayRequest(
                StaffName: "Omar", PayrollMonth: new DateOnly(2026, 10, 1), BaseAmount: 5000m, BonusAmount: 0m,
                DeductionAmount: 0m, MoneyAccountId: salaryAccount.Id, Note: "Oops dup"), Actor, BusinessZone));
        Assert.Equal(409, dup.StatusCode);
        Assert.Equal(11_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));
    }

    [Fact]
    public async Task Concurrent_last_unit_confirmation_and_vault_overdraft_never_oversell_or_go_negative()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 10, 22, 10, 0, 0, TimeSpan.Zero));
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(clock);
        var retailFactory = Factory<RetailDbContext>(database);

        // 1. Concurrent last-unit race: 1 available unit, 2 New orders both try to Confirm at the exact same instant
        var item = await retail.PublishedItemAsync("Last GPU", 1, 5000m, cost: 3500m);
        var order1 = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], fulfillment: OrderFulfillment.Pickup, phone: "01011110001"));
        var order2 = await retail.CheckoutAsync(Checkout([StockLine(item.Id, 1)], fulfillment: OrderFulfillment.Pickup, phone: "01011110002"));

        var confirmOutcomes = await Task.WhenAll(
            TryAsync(() => retail.StatusWithoutPaymentAsync(order1, OrderStatus.Confirmed)),
            TryAsync(() => retail.StatusWithoutPaymentAsync(order2, OrderStatus.Confirmed)));

        Assert.Equal(1, confirmOutcomes.Count(ok => ok));
        Assert.Equal(1, confirmOutcomes.Count(ok => !ok));

        await using (var db = await retailFactory.CreateDbContextAsync())
        {
            Assert.Equal(1, await db.OrderItemComponents.CountAsync());
            Assert.Equal(UnitStatus.Sold, (await db.Units.SingleAsync()).Status);
        }

        // 2. Concurrent vault overdraft race: Cash has 1000 EGP; two 700 EGP expenses race concurrently
        await retail.FundAsync(1000m, MoneyAccountKind.Cash);
        var exp1 = new ExpenseCreateRequest(new DateOnly(2026, 10, 22), 700m, "إيجار", ExpenseClassification.GeneralOverhead, "Race 1", null, null);
        var exp2 = new ExpenseCreateRequest(new DateOnly(2026, 10, 22), 700m, "إيجار", ExpenseClassification.GeneralOverhead, "Race 2", null, null);

        var expenseOutcomes = await Task.WhenAll(
            TryAsync(() => retail.Expenses.CreateExpenseAsync(exp1, Actor)),
            TryAsync(() => retail.Expenses.CreateExpenseAsync(exp2, Actor)));

        Assert.Equal(1, expenseOutcomes.Count(ok => ok));
        Assert.Equal(1, expenseOutcomes.Count(ok => !ok));
        Assert.Equal(300m, await retail.BalanceAsync(MoneyAccountKind.Cash));
    }

    [Fact]
    public async Task Excluded_from_stock_value_units_stay_sellable_without_inflating_stock_value_snapshot()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 10, 25, 10, 0, 0, TimeSpan.Zero));
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices(clock);
        var unitStockValue = new UnitStockValueService(Factory<RetailDbContext>(database));

        var item = await retail.ReceiveItemAsync(new ReceiptLine("Demo Monitor", "New", 2, 2500m, 4000m));
        var unit0 = item.Units[0];
        await unitStockValue.SetExcludedAsync(unit0.Id, new UnitStockValueRequest(true));
        clock.Advance(TimeSpan.FromDays(31));

        // Only 1 unit counts in stock value (2500, not 5000), yet BOTH units remain Available and sellable!
        var dash = await retail.Dashboard.BuildAsync(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31), BusinessZone);
        Assert.Equal(2_500m, dash.Snapshot.StockValueAtCost);
        Assert.Equal((2, 2_500m), (dash.StockAging.Count, dash.StockAging.CostTotal));
        Assert.Equal(0m, dash.StockAging.Oldest.Single(unit => unit.UnitId == unit0.Id).Cost);
        Assert.Equal(2_500m, dash.StockAging.Oldest.Single(unit => unit.UnitId != unit0.Id).Cost);

        var sale = await retail.CompletedSaleAsync(Sale([StockLine(item.Id, 2, 4000m)], payments: [new PosPaymentRequest(OrderPaymentMethod.Cash, 8000m)]));
        Assert.Equal(OrderStatus.Completed, sale.Status);
        Assert.Equal(8_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));
    }

    private static async Task<bool> TryAsync(Func<Task> action)
    {
        try
        {
            await action();
            return true;
        }
        catch (RetailException ex) when (ex.StatusCode is 400 or 409)
        {
            return false;
        }
        catch (PurchasingException ex) when (ex.StatusCode is 400 or 409)
        {
            return false;
        }
    }
}
