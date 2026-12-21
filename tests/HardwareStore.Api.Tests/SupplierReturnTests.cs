using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>Phase 03 — Dedicated PostgreSQL 17 integration tests for supplier returns, ownership, settlement validation, and status guards.</summary>
[Trait("Category", "RequiresDocker")]
public sealed class SupplierReturnPostgreSqlTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly Guid Actor = Guid.NewGuid();
    private static readonly DateOnly Day = new(2026, 11, 15);

    private sealed class Harness(OwnerBootstrapDatabase database)
    {
        public SellerService Sellers { get; } = new(Factory<PurchasingDbContext>(database), TimeProvider.System);
        public PurchaseService Purchases { get; } = new(Factory<PurchasingDbContext>(database), TimeProvider.System, BusinessZone);
        public SupplierCreditService Credits { get; } = new(Factory<PurchasingDbContext>(database), TimeProvider.System, BusinessZone);
        public RetailTestServices Retail { get; } = database.CreateRetailServices();
        public PurchaseReceiptService Receipts => new PurchaseReceiptTesting(database, Purchases, Retail).Create();
        public SupplierReturnService Returns { get; } = new(Factory<RetailDbContext>(database), TimeProvider.System, BusinessZone);
        public SupplierReturnCoordinator Coordinator => new(Sellers, Purchases, Returns, Credits);
        public IDbContextFactory<RetailDbContext> RetailFactory { get; } = Factory<RetailDbContext>(database);

        private static TestFactory<T> Factory<T>(OwnerBootstrapDatabase db) where T : DbContext => new(db.ConnectionString);
    }

    private sealed class TestFactory<T>(string connectionString) : IDbContextFactory<T> where T : DbContext
    {
        public T CreateDbContext() =>
            (T)Activator.CreateInstance(typeof(T), new DbContextOptionsBuilder<T>().UseNpgsql(connectionString).Options)!;
    }

    [Fact]
    public async Task Unit_without_purchase_id_still_checks_supplier_ownership_and_populates_purchase_code()
    {
        var h = new Harness(await fixture.CreateDatabaseAsync());
        var sellerA = await h.Sellers.CreateAsync(new SellerRequest(SellerKind.Company, "Seller A", "01011110001", null, null, null, null, null));
        var sellerB = await h.Sellers.CreateAsync(new SellerRequest(SellerKind.Company, "Seller B", "01011110002", null, null, null, null, null));
        var draft = await h.Purchases.CreateAsync(new PurchaseRequest(sellerA.Id, PurchaseKind.Parts, false, null, Day, null,
            SellerPaymentMethod.Cash, 0m, 0m, null, [new PurchaseLineRequest("RTX 4070", "Used", 1, 15000m, 19000m, SerialNumber: "SN-OWN-1")]), Actor);
        var received = await h.Receipts.ReceiveAsync(draft.Id, Actor);
        var unitId = received.Items.Items.Single().Units.Single().Id;

        // Passing UnitId of Seller A with Seller B and PurchaseId=null MUST fail 400 (P03-BUG-03).
        var wrongSeller = await Assert.ThrowsAsync<RetailException>(() => h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(sellerB.Id, null, unitId, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.CreditNote, 15000m, null, "Wrong supplier attempt", null), Actor));
        Assert.Equal(400, wrongSeller.StatusCode);

        // Passing UnitId of Seller A with Seller A and PurchaseId=null succeeds AND fills PurchaseId + PurchaseCode!
        var created = await h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(sellerA.Id, null, unitId, null, null, null, ReturnCategory.Warranty,
                SupplierReturnSettlement.CreditNote, 15000m, null, "Warranty RMA", null), Actor);
        Assert.Equal(draft.Id, created.PurchaseId);
        Assert.Equal(draft.Code, created.PurchaseCode);
        Assert.Equal(SupplierReturnSettlement.CreditNote, created.Settlement);
        Assert.Equal(15000m, created.RefundAmount);
    }

    [Fact]
    public async Task Non_purchase_unit_cannot_be_attached_to_an_explicit_purchase()
    {
        var h = new Harness(await fixture.CreateDatabaseAsync());
        var seller = await h.Sellers.CreateAsync(new SellerRequest(SellerKind.Company, "Supplier X", "01011110003", null, null, null, null, null));
        var draft = await h.Purchases.CreateAsync(new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
            SellerPaymentMethod.Cash, 0m, 0m, null, [new PurchaseLineRequest("SSD 1TB", "New", 1, 2000m, 2800m)]), Actor);
        await h.Receipts.ReceiveAsync(draft.Id, Actor);

        // Direct/imported unit with ReceiptId == null
        var importedItem = await h.Retail.ReceiveItemAsync(new ReceiptLine("Imported RAM", "New", 1, 1000m, 1500m));
        var importedUnit = importedItem.Units.Single();
        await using (var db = await h.RetailFactory.CreateDbContextAsync())
        {
            var u = await db.Units.SingleAsync(x => x.Id == importedUnit.Id);
            u.ReceiptId = null;
            await db.SaveChangesAsync();
        }

        var ex = await Assert.ThrowsAsync<RetailException>(() => h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(seller.Id, draft.Id, importedUnit.Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.DeductFromOwed, 1000m, null, "Not from this PO", null), Actor));
        Assert.Equal(400, ex.StatusCode);
    }

    [Fact]
    public async Task Validation_rejects_zero_deduction_overlong_reason_and_rounds_refund_before_balance_check()
    {
        var h = new Harness(await fixture.CreateDatabaseAsync());
        var seller = await h.Sellers.CreateAsync(new SellerRequest(SellerKind.Company, "Supplier V", "01011110004", null, null, null, null, null));
        var draft = await h.Purchases.CreateAsync(new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
            SellerPaymentMethod.Cash, 0m, 0m, null, [new PurchaseLineRequest("PSU 750W", "New", 2, 1000m, 1500m)]), Actor);
        var received = await h.Receipts.ReceiveAsync(draft.Id, Actor);
        var units = received.Items.Items.Single().Units;

        // DeductFromOwed with 0 -> 400
        var zeroDeduct = await Assert.ThrowsAsync<RetailException>(() => h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(seller.Id, draft.Id, units[0].Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.DeductFromOwed, 0m, null, "Zero deduction", null), Actor));
        Assert.Equal(400, zeroDeduct.StatusCode);

        // Reason > 500 chars -> 400 (not 500 DB error)
        var longReason = await Assert.ThrowsAsync<RetailException>(() => h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(seller.Id, draft.Id, units[0].Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.CreditNote, 500m, null, new string('R', 501), null), Actor));
        Assert.Equal(400, longReason.StatusCode);

        // Fractional RefundAmount 2000.004 rounds to 2000.00 == Remaining -> succeeds!
        var rounded = await h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(seller.Id, draft.Id, units[0].Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.DeductFromOwed, 2000.004m, null, "Exact after rounding", null), Actor);
        Assert.Equal(2000m, rounded.RefundAmount);
        Assert.Equal(0m, (await h.Purchases.GetAsync(draft.Id)).Remaining);
    }

    [Fact]
    public async Task Only_available_or_scrapped_units_can_be_returned_to_supplier()
    {
        var h = new Harness(await fixture.CreateDatabaseAsync());
        await h.Retail.FundAsync(10_000m);
        var seller = await h.Sellers.CreateAsync(new SellerRequest(SellerKind.Company, "Supplier S", "01011110005", null, null, null, null, null));
        var draft = await h.Purchases.CreateAsync(new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
            SellerPaymentMethod.Cash, 0m, 0m, null,
            [
                new PurchaseLineRequest("CPU A", "New", 1, 2000m, 3000m),
                new PurchaseLineRequest("CPU B", "New", 1, 2000m, 3000m)
            ]), Actor);
        var received = await h.Receipts.ReceiveAsync(draft.Id, Actor);
        var itemA = received.Items.Items.Single(i => i.ModelName == "CPU A");
        var unitA = itemA.Units.Single();
        var unitB = received.Items.Items.Single(i => i.ModelName == "CPU B").Units.Single();

        // Put unitB in an assembly -> InAssembly MUST be rejected (409)
        await h.Retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Build", [unitB.Id]));
        var inBuildErr = await Assert.ThrowsAsync<RetailException>(() => h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(seller.Id, draft.Id, unitB.Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.CreditNote, 2000m, null, "In build", null), Actor));
        Assert.Equal(409, inBuildErr.StatusCode);

        // Sell unitA -> Sold MUST be rejected (409)
        var order = await h.Retail.CompletedSaleAsync(RetailMoney.PaidSale(itemA, 3000m));
        var soldErr = await Assert.ThrowsAsync<RetailException>(() => h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(seller.Id, draft.Id, unitA.Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.CreditNote, 2000m, null, "Already sold", null), Actor));
        Assert.Equal(409, soldErr.StatusCode);

        // Open customer return -> PendingInspection MUST be rejected (409)
        var orderLine = order.Items.Single();
        var custRet = await h.Retail.Returns.CreateReturnAsync(new ReturnCreateRequest(order.Id, orderLine.Id, unitA.Id, 3000m, "Faulty"), Actor);
        var pendingErr = await Assert.ThrowsAsync<RetailException>(() => h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(seller.Id, draft.Id, unitA.Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.CreditNote, 2000m, null, "Pending inspection", null), Actor));
        Assert.Equal(409, pendingErr.StatusCode);

        // Inspect as Scrap -> Scrapped MUST be accepted!
        await h.Retail.Returns.InspectReturnAsync(custRet.Id, new ReturnInspectRequest("Scrap", "Dead board", custRet.RowVersion), Actor);
        var returnedScrap = await h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(seller.Id, draft.Id, unitA.Id, null, null, null, ReturnCategory.Warranty,
                SupplierReturnSettlement.RefundToAccount, 2000m, null, "RMA dead scrap", null), Actor);
        Assert.Equal(SupplierReturnSettlement.RefundToAccount, returnedScrap.Settlement);

        // Returning the same unit a second time (Status == Returned) -> 409!
        var dupErr = await Assert.ThrowsAsync<RetailException>(() => h.Coordinator.CreateAsync(
            new SupplierReturnCreateRequest(seller.Id, draft.Id, unitA.Id, null, null, null, ReturnCategory.Warranty,
                SupplierReturnSettlement.CreditNote, 2000m, null, "Duplicate return", null), Actor));
        Assert.Equal(409, dupErr.StatusCode);
    }
}
