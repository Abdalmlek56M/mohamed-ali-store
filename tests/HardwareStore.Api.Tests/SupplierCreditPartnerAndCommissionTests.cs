using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 03 Batch 4 — Isolated PostgreSQL 17 integration &amp; HTTP tests for:
/// - DEC-14 Supplier Credit Ledger (real balance, explicit manual application, no auto-deduct, no cross-supplier leak, concurrency, redaction)
/// - DEC-14 Partner Return Settlements (before sale, after sale+customer return without double reversal, CreditNote != cash, no invented debt)
/// - FUT-07 Direct Item Commission Foundation (beneficiaries without login/roles, multi-agreement preview, partial receipt accrual even unpaid,
///   supplier-return reversal before &amp; after payout, customer return non-reversal of purchase commission, Finance.Disburse payout, cost/profit redaction)
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class SupplierCreditPartnerAndCommissionTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string PurchasingBase = "/api/v1/admin/purchasing";
    private const string RetailBase = "/api/v1/admin/retail";
    private static readonly DateOnly Day = new(2026, 12, 18);

    private static ContextFactory<T> Factory<T>(OwnerBootstrapDatabase db) where T : DbContext => new(db.ConnectionString);

    private sealed class ContextFactory<T>(string connectionString) : IDbContextFactory<T> where T : DbContext
    {
        public T CreateDbContext() =>
            (T)Activator.CreateInstance(typeof(T), new DbContextOptionsBuilder<T>().UseNpgsql(connectionString).Options)!;
    }

    [Fact]
    public async Task Purchasing_and_retail_db_contexts_have_no_pending_model_changes_after_M60_and_M79()
    {
        var database = await fixture.CreateDatabaseAsync();
        await using var purchasingDb = Factory<PurchasingDbContext>(database).CreateDbContext();
        await using var retailDb = Factory<RetailDbContext>(database).CreateDbContext();

        Assert.False(purchasingDb.Database.HasPendingModelChanges(), "PurchasingDbContext has pending model changes after M60.");
        Assert.False(retailDb.Database.HasPendingModelChanges(), "RetailDbContext has pending model changes after M79.");
    }

    [Fact]
    public async Task Supplier_credit_ledger_follows_DEC14_example_prevents_auto_deduct_cross_supplier_and_double_spend()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(50_000m, MoneyAccountKind.Cash);

        await AdminApiFactory.StaffAsync(database, "admin-buyer@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Finance.Disburse", "Inventory.ViewCosts", "Inventory.ViewSerials");
        await AdminApiFactory.StaffAsync(database, "viewer-nocost@example.test",
            "Purchasing.View");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var buyer = await AdminApiFactory.SignedInAsync(factory, "admin-buyer@example.test");
        using var viewer = await AdminApiFactory.SignedInAsync(factory, "viewer-nocost@example.test");

        var sellerA = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/sellers",
            new SellerRequest(SellerKind.Company, "Credit Supplier A", "01055550001", null, null, null, null, null)))
            .Content.ReadFromJsonAsync<SellerView>())!;
        var sellerB = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/sellers",
            new SellerRequest(SellerKind.Company, "Credit Supplier B", "01055550002", null, null, null, null, null)))
            .Content.ReadFromJsonAsync<SellerView>())!;

        // 1) PO1 for Seller A: 1 unit @ 10,000 paid in cash -> Cash vault drops from 50,000 to 40,000.
        var po1 = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases",
            new PurchaseRequest(sellerA.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 10_000m, 0m, null,
                [new PurchaseLineRequest("RTX 4070 Ti", "New", 1, 10_000m, 12_500m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var rec1 = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{po1.Id}/receive",
            new PurchaseReceiveRequest(po1.RowVersion, "po1-r1")))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var unit1Id = rec1.Items.Items.Single().Units.Single().Id;
        Assert.Equal(40_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        // 2) Zero CreditNote rejected 400.
        var zeroCreditRes = await TestSignIn.PostJsonAsync(buyer, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(sellerA.Id, po1.Id, unit1Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.CreditNote, 0m, null, "Zero credit rejected", null));
        Assert.Equal(HttpStatusCode.BadRequest, zeroCreditRes.StatusCode);

        // 3) Return unit1 with CreditNote = 10,000 -> Cash vault UNCHANGED (40,000), Seller A available credit = 10,000!
        var ret1Res = await TestSignIn.PostJsonAsync(buyer, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(sellerA.Id, po1.Id, unit1Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.CreditNote, 10_000m, null, "RMA credit note", null));
        Assert.Equal(HttpStatusCode.OK, ret1Res.StatusCode);
        Assert.Equal(40_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        var ledgerAfterIssue = (await buyer.GetFromJsonAsync<SupplierCreditLedgerView>($"{PurchasingBase}/sellers/{sellerA.Id}/credits"))!;
        Assert.Equal(10_000m, ledgerAfterIssue.AvailableCredit);
        Assert.Equal(10_000m, ledgerAfterIssue.IssuedTotal);
        Assert.Equal(0m, ledgerAfterIssue.UsedTotal);
        Assert.Single(ledgerAfterIssue.Entries);

        var profileAfterIssue = (await buyer.GetFromJsonAsync<SellerProfileView>($"{PurchasingBase}/sellers/{sellerA.Id}/profile"))!;
        Assert.Equal(10_000m, profileAfterIssue.AvailableCredit);
        Assert.Equal(0m, profileAfterIssue.UsedCredit);

        // 4) New PO2 for Seller A: 30,000 unpaid -> NO automatic credit deduction!
        var po2 = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases",
            new PurchaseRequest(sellerA.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("CPU Bundle", "New", 3, 10_000m, 12_000m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var rec2 = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{po2.Id}/receive",
            new PurchaseReceiveRequest(po2.RowVersion, "po2-r1")))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        Assert.Equal(30_000m, rec2.Purchase.Remaining);
        Assert.Equal(0m, rec2.Purchase.CreditAppliedAmount);

        // 5) Unauthorized viewer without Purchasing.PostBill CANNOT apply credit -> 403.
        var unauthApply = await TestSignIn.PostJsonAsync(viewer, $"{PurchasingBase}/purchases/{po2.Id}/apply-credit",
            new ApplySupplierCreditRequest(6_000m, rec2.Purchase.RowVersion, "apply-unauth"));
        Assert.Equal(HttpStatusCode.Forbidden, unauthApply.StatusCode);

        // 6) Explicit apply 6,000 credit on PO2 -> leaves 4,000 credit & 24,000 owed, ZERO cash movement!
        var apply1Res = await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{po2.Id}/apply-credit",
            new ApplySupplierCreditRequest(6_000m, rec2.Purchase.RowVersion, "apply-po2-6k", "Partial credit use"));
        Assert.Equal(HttpStatusCode.OK, apply1Res.StatusCode);
        var po2AfterCredit = (await apply1Res.Content.ReadFromJsonAsync<PurchaseView>())!;
        Assert.Equal(6_000m, po2AfterCredit.CreditAppliedAmount);
        Assert.Equal(24_000m, po2AfterCredit.Remaining);
        Assert.Equal(0m, po2AfterCredit.PaidAmount);
        Assert.Contains(po2AfterCredit.Payments ?? [], p => p.Method == PurchasePaymentMethod.CreditApplied && p.Amount == 6_000m && p.MoneyAccountId is null);
        Assert.Equal(40_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        // 7) Idempotent retry with same idempotencyKey does NOT deduct again.
        var applyRetry = await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{po2.Id}/apply-credit",
            new ApplySupplierCreditRequest(6_000m, po2AfterCredit.RowVersion, "apply-po2-6k", "Retry"));
        Assert.Equal(HttpStatusCode.OK, applyRetry.StatusCode);
        var po2Retry = (await applyRetry.Content.ReadFromJsonAsync<PurchaseView>())!;
        Assert.Equal(6_000m, po2Retry.CreditAppliedAmount);
        Assert.Equal(24_000m, po2Retry.Remaining);

        var ledgerAfter6k = (await buyer.GetFromJsonAsync<SupplierCreditLedgerView>($"{PurchasingBase}/sellers/{sellerA.Id}/credits"))!;
        Assert.Equal(4_000m, ledgerAfter6k.AvailableCredit);
        Assert.Equal(6_000m, ledgerAfter6k.UsedTotal);

        // 8) Viewer without Inventory.ViewCosts gets null (never 0) for credit ledger & profile credit fields.
        var redactedLedger = (await viewer.GetFromJsonAsync<SupplierCreditLedgerView>($"{PurchasingBase}/sellers/{sellerA.Id}/credits"))!;
        Assert.Null(redactedLedger.AvailableCredit);
        Assert.Null(redactedLedger.IssuedTotal);
        Assert.Null(redactedLedger.UsedTotal);
        Assert.Contains("availableCredit", redactedLedger.RedactedFields ?? []);
        Assert.All(redactedLedger.Entries, e => Assert.Null(e.Amount));

        var redactedPo2 = (await viewer.GetFromJsonAsync<PurchaseView>($"{PurchasingBase}/purchases/{po2.Id}"))!;
        Assert.Null(redactedPo2.CreditAppliedAmount);
        Assert.Contains("creditAppliedAmount", redactedPo2.RedactedFields ?? []);

        // 9) Cross-supplier protection: Seller B PO cannot use Seller A's remaining 4,000 credit!
        var poB = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases",
            new PurchaseRequest(sellerB.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("SSD 2TB", "New", 1, 5_000m, 6_500m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var recB = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{poB.Id}/receive",
            new PurchaseReceiveRequest(poB.RowVersion, "poB-r1")))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var crossRes = await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{poB.Id}/apply-credit",
            new ApplySupplierCreditRequest(1_000m, recB.Purchase.RowVersion, "cross-supplier"));
        Assert.Equal(HttpStatusCode.Conflict, crossRes.StatusCode);
        using (var doc = JsonDocument.Parse(await crossRes.Content.ReadAsStringAsync()))
            Assert.Equal("INSUFFICIENT_SUPPLIER_CREDIT", doc.RootElement.GetProperty("code").GetString());

        // 10) Concurrent double-spend test: 2 bills (PO3 & PO4) for Seller A simultaneously try to spend the last 4,000 credit.
        var po3 = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases",
            new PurchaseRequest(sellerA.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("RAM Kit A", "New", 1, 5_000m, 6_500m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var rec3 = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{po3.Id}/receive",
            new PurchaseReceiveRequest(po3.RowVersion, "po3-r1")))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;

        var po4 = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases",
            new PurchaseRequest(sellerA.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("RAM Kit B", "New", 1, 5_000m, 6_500m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var rec4 = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{po4.Id}/receive",
            new PurchaseReceiveRequest(po4.RowVersion, "po4-r1")))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;

        // Reusing PO2's idempotencyKey on PO3 MUST fail 409!
        var reusedKeyRes = await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{po3.Id}/apply-credit",
            new ApplySupplierCreditRequest(1_000m, rec3.Purchase.RowVersion, "apply-po2-6k"));
        Assert.Equal(HttpStatusCode.Conflict, reusedKeyRes.StatusCode);

        var t1 = TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{po3.Id}/apply-credit",
            new ApplySupplierCreditRequest(4_000m, rec3.Purchase.RowVersion, "race-po3"));
        var t2 = TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{po4.Id}/apply-credit",
            new ApplySupplierCreditRequest(4_000m, rec4.Purchase.RowVersion, "race-po4"));
        var raceResults = await Task.WhenAll(t1, t2);
        Assert.Equal(1, raceResults.Count(r => r.StatusCode == HttpStatusCode.OK));
        Assert.Equal(1, raceResults.Count(r => r.StatusCode == HttpStatusCode.Conflict));

        var finalLedger = (await buyer.GetFromJsonAsync<SupplierCreditLedgerView>($"{PurchasingBase}/sellers/{sellerA.Id}/credits"))!;
        Assert.Equal(0m, finalLedger.AvailableCredit);
        Assert.Equal(10_000m, finalLedger.UsedTotal);
        Assert.Equal(40_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));
    }

    [Fact]
    public async Task Partner_return_settlements_cover_before_sale_credit_note_loss_rules_and_after_sale_without_double_reversal()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var purchasingFactory = Factory<PurchasingDbContext>(database);
        var retailFactory = Factory<RetailDbContext>(database);
        var sellers = new SellerService(purchasingFactory, TimeProvider.System);
        var purchases = new PurchaseService(purchasingFactory, TimeProvider.System, BusinessZone);
        var credits = new SupplierCreditService(purchasingFactory, TimeProvider.System, BusinessZone);
        var receiver = new PurchaseReceiptTesting(database, purchases, retail).Create();
        var supplierReturns = new SupplierReturnService(retailFactory, TimeProvider.System, BusinessZone);
        var coordinator = new SupplierReturnCoordinator(sellers, purchases, supplierReturns, credits);
        var actor = Guid.NewGuid();

        await retail.FundAsync(100_000m, MoneyAccountKind.Cash);
        var partnerNoLoss = await retail.CreateAsync("Partner NoLoss", 50m, lossSharing: false);
        var partnerWithLoss = await retail.CreateAsync("Partner WithLoss", 50m, lossSharing: true);
        var seller = await sellers.CreateAsync(new SellerRequest(SellerKind.Company, "Partner Supplier", "01055550010", null, null, null, null, null));

        // Receive 4 financed units for Partner NoLoss (4 x 4,000) and 1 for Partner WithLoss (1 x 5,000)
        var draft = await purchases.CreateAsync(new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
            SellerPaymentMethod.Cash, 0m, 0m, null,
            [
                new PurchaseLineRequest("GPU P-A1", "Used", 1, 4_000m, 6_000m, PartnerId: partnerNoLoss.Id),
                new PurchaseLineRequest("GPU P-A2", "Used", 1, 4_000m, 6_000m, PartnerId: partnerNoLoss.Id),
                new PurchaseLineRequest("GPU P-A3", "Used", 1, 4_000m, 6_000m, PartnerId: partnerNoLoss.Id),
                new PurchaseLineRequest("GPU P-A4", "Used", 1, 4_000m, 6_000m, PartnerId: partnerNoLoss.Id),
                new PurchaseLineRequest("GPU P-B1", "Used", 1, 5_000m, 7_000m, PartnerId: partnerWithLoss.Id)
            ], PayFromCash: true), actor);
        var received = await receiver.ReceiveAsync(draft.Id, actor);
        var items = received.Items.Items;
        var unitA1 = items[0].Units.Single().Id;
        var unitA2 = items[1].Units.Single().Id;
        var unitA3 = items[2].Units.Single().Id;
        var itemA4 = items[3];
        var unitA4 = itemA4.Units.Single().Id;
        var unitB1 = items[4].Units.Single().Id;

        // Case 1: Before sale, full cash refund -> FinancingReversedPendingPayoutTiming, CashCollected = true
        await coordinator.CreateAsync(new SupplierReturnCreateRequest(seller.Id, draft.Id, unitA1, null, null, null,
            ReturnCategory.Damaged, SupplierReturnSettlement.RefundToAccount, 4_000m, null, "Full refund before sale", null), actor);

        // Case 2: Before sale, CreditNote -> PendingCreditRealization, CashCollected = false
        await coordinator.CreateAsync(new SupplierReturnCreateRequest(seller.Id, draft.Id, unitA2, null, null, null,
            ReturnCategory.Warranty, SupplierReturnSettlement.CreditNote, 4_000m, null, "Credit note before sale", null), actor);

        // Case 3: Before sale, partial loss (3,000 of 4,000) WITHOUT LossSharingEnabled -> LossWithoutAgreementNoPartnerDebt, PartnerDebtCreated == 0
        await coordinator.CreateAsync(new SupplierReturnCreateRequest(seller.Id, draft.Id, unitA3, null, null, null,
            ReturnCategory.Damaged, SupplierReturnSettlement.RefundToAccount, 3_000m, null, "Partial loss no agreement", null), actor);

        // Case 4: Before sale, partial loss (3,500 of 5,000) WITH LossSharingEnabled -> LossPendingOwnerSplitDecision, PartnerDebtCreated == 0 (held for owner!)
        await coordinator.CreateAsync(new SupplierReturnCreateRequest(seller.Id, draft.Id, unitB1, null, null, null,
            ReturnCategory.Damaged, SupplierReturnSettlement.RefundToAccount, 3_500m, null, "Partial loss with agreement", null), actor);

        // Case 5: Sell unitA4 (cost 4,000, price 6,000 -> partner earning 1,000) -> customer returns -> inspect (earning reversed ONCE) -> supplier return!
        var saleOrder = await retail.CompletedSaleAsync(RetailMoney.PaidSale(itemA4, 6_000m));
        var orderItemId = saleOrder.Items.Single().Id;
        var customerRet = await retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(saleOrder.Id, orderItemId, unitA4, 6_000m, "Defective GPU", ReturnCategory.Damaged), actor);
        await retail.Returns.InspectReturnAsync(customerRet.Id, new ReturnInspectRequest("Used", "Back for RMA", customerRet.RowVersion), actor);

        var earningsAfterCustomerReturn = await retail.PartnerLedger.ListEarningsAsync(partnerNoLoss.Id);
        Assert.Single(earningsAfterCustomerReturn);
        Assert.Equal(EarningStatus.Reversed, earningsAfterCustomerReturn[0].Status);

        await coordinator.CreateAsync(new SupplierReturnCreateRequest(seller.Id, draft.Id, unitA4, null, null, null,
            ReturnCategory.Damaged, SupplierReturnSettlement.RefundToAccount, 4_000m, null, "Supplier return after customer return", null), actor);

        // Verify NO double-reversal of partner earnings & NO invented partner adjustments!
        var earningsAfterSupplierReturn = await retail.PartnerLedger.ListEarningsAsync(partnerNoLoss.Id);
        Assert.Single(earningsAfterSupplierReturn);
        Assert.Equal(EarningStatus.Reversed, earningsAfterSupplierReturn[0].Status);
        Assert.Empty(await retail.PartnerLedger.ListAdjustmentsAsync(partnerNoLoss.Id));
        Assert.Empty(await retail.PartnerLedger.ListAdjustmentsAsync(partnerWithLoss.Id));

        // Verify unit.PartnerId history is preserved while active unsold financed parts dropped to 0!
        var partnerADetail = await retail.Partners.GetAsync(partnerNoLoss.Id);
        Assert.Empty(partnerADetail.FinancedParts);
        await using (var db = retailFactory.CreateDbContext())
        {
            var storedUnit = await db.Units.AsNoTracking().SingleAsync(u => u.Id == unitA4);
            Assert.Equal(partnerNoLoss.Id, storedUnit.PartnerId);
            Assert.Equal(UnitStatus.Returned, storedUnit.Status);
        }

        // Verify settlement rows via HTTP endpoint (Finance.ViewReports)
        await AdminApiFactory.StaffAsync(database, "finance-viewer@example.test", "Finance.ViewReports");
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var financeViewer = await AdminApiFactory.SignedInAsync(factory, "finance-viewer@example.test");

        var settlementsA = (await financeViewer.GetFromJsonAsync<List<PartnerReturnSettlementView>>(
            $"{RetailBase}/partners/{partnerNoLoss.Id}/return-settlements"))!;
        Assert.Equal(4, settlementsA.Count);

        var sA1 = settlementsA.Single(s => s.UnitId == unitA1);
        Assert.Equal(PartnerReturnSettlementOutcome.FinancingReversedPendingPayoutTiming, sA1.OutcomeStatus);
        Assert.True(sA1.CashCollected);
        Assert.Equal(0m, sA1.VarianceAmount);
        Assert.False(sA1.PriorSaleEarningReversed);

        var sA2 = settlementsA.Single(s => s.UnitId == unitA2);
        Assert.Equal(PartnerReturnSettlementOutcome.PendingCreditRealization, sA2.OutcomeStatus);
        Assert.False(sA2.CashCollected);

        var sA3 = settlementsA.Single(s => s.UnitId == unitA3);
        Assert.Equal(PartnerReturnSettlementOutcome.LossWithoutAgreementNoPartnerDebt, sA3.OutcomeStatus);
        Assert.Equal(-1_000m, sA3.VarianceAmount);
        Assert.Equal(0m, sA3.PartnerDebtCreated);

        var sA4 = settlementsA.Single(s => s.UnitId == unitA4);
        Assert.Equal(PartnerReturnSettlementOutcome.FinancingReversedPendingPayoutTiming, sA4.OutcomeStatus);
        Assert.True(sA4.PriorSaleEarningReversed);

        var settlementsB = (await financeViewer.GetFromJsonAsync<List<PartnerReturnSettlementView>>(
            $"{RetailBase}/partners/{partnerWithLoss.Id}/return-settlements"))!;
        var sB1 = Assert.Single(settlementsB);
        Assert.Equal(PartnerReturnSettlementOutcome.LossPendingOwnerSplitDecision, sB1.OutcomeStatus);
        Assert.Equal(-1_500m, sB1.VarianceAmount);
        Assert.Equal(0m, sB1.PartnerDebtCreated);
        Assert.True(sB1.RequiresOwnerDecision);
    }

    [Theory]
    [InlineData("Finance.ViewReports")]
    [InlineData("Finance.ViewVaults")]
    [InlineData("Finance.VerifyPayment")]
    public async Task Commission_recovery_checks_every_grant_before_looking_up_the_entry(string missingGrant)
    {
        var database = await fixture.CreateDatabaseAsync();
        const string email = "collector-limited@example.test";
        string[] grants = ["Finance.ViewReports", "Finance.ViewVaults", "Finance.VerifyPayment"];
        await AdminApiFactory.StaffAsync(database, email, grants.Where(grant => grant != missingGrant).ToArray());
        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var limited = await AdminApiFactory.SignedInAsync(factory, email);
        var code = await AdminApiFactory.StepUpAsync(limited, factory, email);
        var path = $"{RetailBase}/commissions/beneficiaries/{Guid.NewGuid()}/entries/{Guid.NewGuid()}/recoveries";
        var request = new CommissionRecoveryRequest(Guid.NewGuid(), Guid.NewGuid(), 60m, "Cash received");
        using var response = await TestSignIn.PostJsonAsync(limited, path, request, code);
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Direct_item_commissions_handle_multi_agreements_partial_receipt_reversals_payouts_and_cost_redaction()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(50_000m, MoneyAccountKind.Cash);
        var cashAccount = await retail.AccountAsync(MoneyAccountKind.Cash);

        await AdminApiFactory.StaffAsync(database, "comm-manager@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Inventory.ViewCosts", "Inventory.ViewSerials");
        await AdminApiFactory.StaffAsync(database, "comm-disburser@example.test",
            "Purchasing.View", "Finance.Disburse", "Inventory.ViewCosts");
        await AdminApiFactory.StaffAsync(database, "comm-nocost@example.test",
            "Purchasing.View");

        const string collectorEmail = "comm-collector@example.test";
        var collectorId = await AdminApiFactory.StaffAsync(database, collectorEmail,
            "Finance.ViewReports", "Finance.ViewVaults", "Finance.VerifyPayment");
        int initialUserAccounts;
        await using (var idb = Factory<IdentityDbContext>(database).CreateDbContext())
            initialUserAccounts = await idb.UserAccounts.CountAsync();

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var manager = await AdminApiFactory.SignedInAsync(factory, "comm-manager@example.test");
        using var disburser = await AdminApiFactory.SignedInAsync(factory, "comm-disburser@example.test");
        using var noCost = await AdminApiFactory.SignedInAsync(factory, "comm-nocost@example.test");

        // 1) Register two beneficiaries (Broker + Employee) -> MUST create ZERO Identity login accounts or roles!
        var brokerA = (await (await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "Broker Hassan", "01077770001")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        var employeeB = (await (await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "Employee Karim", "01077770002")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;

        await using (var idb = Factory<IdentityDbContext>(database).CreateDbContext())
            Assert.Equal(initialUserAccounts, await idb.UserAccounts.CountAsync());

        // 2) Create a draft purchase of 5 units @ 8,000 (UNPAID: PaidAmount = 0).
        var seller = (await (await TestSignIn.PostJsonAsync(manager, $"{PurchasingBase}/sellers",
            new SellerRequest(SellerKind.Company, "Commission Supplier", "01077770009", null, null, null, null, null)))
            .Content.ReadFromJsonAsync<SellerView>())!;
        var draft = (await (await TestSignIn.PostJsonAsync(manager, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("RTX 4060 Ti", "Used", 5, 8_000m, 10_500m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var lineId = draft.Lines.Single().Id;

        // 3) Reject unapproved basis (PurchaseFixedAmount / SaleProfitPercent).
        var badBasisRes = await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(brokerA.Id, draft.Id, lineId, null, "PurchaseFixedAmount", null, 100m));
        Assert.Equal(HttpStatusCode.BadRequest, badBasisRes.StatusCode);

        // 4) Create 4 independent direct agreements on the SAME purchase line:
        //    - Broker A: PurchaseNetPercent 2% (160/unit on receipt)
        //    - Employee B: PurchaseNetPercent 1% (80/unit on receipt)
        //    - Broker A: PurchaseProfitPercent 10% (170/unit on order completed+paid — MUST NOT accrue on receipt!)
        //    - Employee B: SaleFixedAmount 75 (75/unit on order completed+paid — MUST NOT accrue on receipt!)
        var agBrokerBuy = (await (await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(brokerA.Id, draft.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 2m)))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        var agEmpBuy = (await (await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(employeeB.Id, draft.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 1m)))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        var agBrokerProfit = (await (await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(brokerA.Id, draft.Id, lineId, null, CommissionBasis.PurchaseProfitPercent, 10m)))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        var agEmpSaleFixed = (await (await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(employeeB.Id, draft.Id, lineId, null, CommissionBasis.SaleFixedAmount, null, 75m)))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;

        Assert.Equal(CommissionAccrualTrigger.OnUnitReceipt, agBrokerBuy.AccrualTrigger);
        Assert.Equal(CommissionAccrualTrigger.OnOrderCompletedAndPaid, agBrokerProfit.AccrualTrigger);
        Assert.Equal(CommissionAccrualTrigger.OnOrderCompletedAndPaid, agEmpSaleFixed.AccrualTrigger);

        // 5) Preview total commitment across all 4 agreements with owner's exact numbers (8,000 / 10,500 / 500 / 300).
        var previewRes = await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/commissions/agreements/preview",
            new CommissionPreviewRequest(lineId, null, 8_000m, 10_500m, 500m, 300m));
        Assert.Equal(HttpStatusCode.OK, previewRes.StatusCode);
        var preview = (await previewRes.Content.ReadFromJsonAsync<CommissionPreviewView>())!;
        Assert.Equal(10_000m, preview.NetSalePrice);
        Assert.Equal(1_700m, preview.ProfitBeforeCommission);
        Assert.Equal(485m, preview.TotalEstimatedObligation); // 160 + 80 + 170 + 75

        // 6) Partial receipt Batch 1: receive 2 of 5 units (even though supplier PaidAmount == 0!).
        var batch1 = (await (await TestSignIn.PostJsonAsync(manager, $"{PurchasingBase}/purchases/{draft.Id}/receive",
            new PurchaseReceiveRequest(draft.RowVersion, "comm-b1", "Batch 1",
                [new PurchaseReceiveLineRequest(lineId, 2)])))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var batch1Units = batch1.Items.Items.SelectMany(i => i.Units).ToList();
        Assert.Equal(2, batch1Units.Count);

        // Idempotent retry of Batch 1 MUST NOT duplicate commission accruals!
        var batch1Retry = await TestSignIn.PostJsonAsync(manager, $"{PurchasingBase}/purchases/{draft.Id}/receive",
            new PurchaseReceiveRequest(draft.RowVersion, "comm-b1", "Batch 1 retry",
                [new PurchaseReceiveLineRequest(lineId, 2)]));
        Assert.Equal(HttpStatusCode.OK, batch1Retry.StatusCode);

        var brokerStmt1 = (await manager.GetFromJsonAsync<CommissionStatementView>(
            $"{RetailBase}/commissions/beneficiaries/{brokerA.Id}/statement"))!;
        Assert.Equal(320m, brokerStmt1.AccruedTotal);
        Assert.Equal(320m, brokerStmt1.OutstandingTotal);
        Assert.Equal(0m, brokerStmt1.PaidTotal);
        Assert.Equal(2, brokerStmt1.Entries.Count); // Only PurchaseNetPercent, NOT PurchaseProfitPercent!

        var empStmt1 = (await manager.GetFromJsonAsync<CommissionStatementView>(
            $"{RetailBase}/commissions/beneficiaries/{employeeB.Id}/statement"))!;
        Assert.Equal(160m, empStmt1.AccruedTotal);
        Assert.Equal(2, empStmt1.Entries.Count); // Only PurchaseNetPercent, NOT SaleFixedAmount!

        // 7) Supplier return of 1 unit from Batch 1 BEFORE payout -> reverses ONLY that 1 unit's accrual!
        var retBeforePayout = await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, draft.Id, batch1Units[0].Id, null, null, null,
                ReturnCategory.Damaged, SupplierReturnSettlement.DeductFromOwed, 8_000m, null, "RMA unit 1 before payout", null));
        Assert.Equal(HttpStatusCode.OK, retBeforePayout.StatusCode);

        var brokerStmt2 = (await manager.GetFromJsonAsync<CommissionStatementView>(
            $"{RetailBase}/commissions/beneficiaries/{brokerA.Id}/statement"))!;
        Assert.Equal(320m, brokerStmt2.AccruedTotal);
        Assert.Equal(160m, brokerStmt2.ReversedTotal);
        Assert.Equal(160m, brokerStmt2.OutstandingTotal);
        Assert.Equal(0m, brokerStmt2.PendingAfterPayoutReviewTotal);

        var empStmt2 = (await manager.GetFromJsonAsync<CommissionStatementView>(
            $"{RetailBase}/commissions/beneficiaries/{employeeB.Id}/statement"))!;
        Assert.Equal(160m, empStmt2.AccruedTotal);
        Assert.Equal(80m, empStmt2.ReversedTotal);
        Assert.Equal(80m, empStmt2.OutstandingTotal);

        // 8) Partial receipt Batch 2: receive remaining 3 units -> +480 accrued for Broker A (total outstanding 640).
        var latestPo = (await manager.GetFromJsonAsync<PurchaseView>($"{PurchasingBase}/purchases/{draft.Id}"))!;
        var batch2 = (await (await TestSignIn.PostJsonAsync(manager, $"{PurchasingBase}/purchases/{draft.Id}/receive",
            new PurchaseReceiveRequest(latestPo.RowVersion, "comm-b2", "Batch 2",
                [new PurchaseReceiveLineRequest(lineId, 3)])))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var batch2Units = batch2.Items.Items.SelectMany(i => i.Units).ToList();
        Assert.Equal(3, batch2Units.Count);

        var brokerStmt3 = (await manager.GetFromJsonAsync<CommissionStatementView>(
            $"{RetailBase}/commissions/beneficiaries/{brokerA.Id}/statement"))!;
        Assert.Equal(800m, brokerStmt3.AccruedTotal);
        Assert.Equal(640m, brokerStmt3.OutstandingTotal);

        // 9) Manual payout requires Finance.Disburse: manager without Finance.Disburse gets 403!
        var forbiddenPayout = await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/commissions/beneficiaries/{brokerA.Id}/payouts",
            new CommissionPayoutRequest(320m, MoneyAccountKind.Cash, cashAccount.Id, Day, "PAY-01", "Blocked", "payout-1"));
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenPayout.StatusCode);

        // Disburser pays 320 (covers batch1Units[1] + batch2Units[0] FIFO) -> posts MoneySource.CommissionPayout!
        var payoutRes = await TestSignIn.PostJsonAsync(disburser, $"{RetailBase}/commissions/beneficiaries/{brokerA.Id}/payouts",
            new CommissionPayoutRequest(320m, MoneyAccountKind.Cash, cashAccount.Id, Day, "PAY-01", "Commission payout", "payout-1"));
        Assert.Equal(HttpStatusCode.Created, payoutRes.StatusCode);
        Assert.Equal(49_680m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        // Idempotent retry of payout-1 MUST NOT pay again!
        var payoutRetry = await TestSignIn.PostJsonAsync(disburser, $"{RetailBase}/commissions/beneficiaries/{brokerA.Id}/payouts",
            new CommissionPayoutRequest(320m, MoneyAccountKind.Cash, cashAccount.Id, Day, "PAY-01", "Commission payout retry", "payout-1"));
        Assert.Equal(HttpStatusCode.Created, payoutRetry.StatusCode);
        Assert.Equal(49_680m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        // 10) Supplier return of ALREADY-PAID unit (batch1Units[1]) AFTER payout:
        //     - Payout & cash vault stay 100% intact (49,680)
        //     - StaffPayrollPayments stays untouched (0)
        //     - Linked negative reversal (-160) created with Status == ReversedAfterPayoutReview!
        var retAfterPayout = await TestSignIn.PostJsonAsync(manager, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, draft.Id, batch1Units[1].Id, null, null, null,
                ReturnCategory.Damaged, SupplierReturnSettlement.CreditNote, 8_000m, null, "RMA unit 2 after payout", null));
        Assert.Equal(HttpStatusCode.OK, retAfterPayout.StatusCode);
        Assert.Equal(49_680m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        var brokerStmt4 = (await manager.GetFromJsonAsync<CommissionStatementView>(
            $"{RetailBase}/commissions/beneficiaries/{brokerA.Id}/statement"))!;
        Assert.Equal(320m, brokerStmt4.PaidTotal);
        Assert.Equal(160m, brokerStmt4.ReversedTotal);
        Assert.Equal(160m, brokerStmt4.PendingAfterPayoutReviewTotal);
        Assert.Equal(320m, brokerStmt4.OutstandingTotal);
        Assert.Single(brokerStmt4.Payouts);
        var reviewReversal = brokerStmt4.Entries.Single(e => e.EntryType == CommissionEntryType.Reversal && e.Status == CommissionEntryStatus.ReversedAfterPayoutReview);
        Assert.Equal(-160m, reviewReversal.Amount);
        Assert.NotNull(reviewReversal.ReversedEntryId);
        Assert.Equal(160m, reviewReversal.RecoverableAmount);

        await using (var rdb = Factory<RetailDbContext>(database).CreateDbContext())
        {
            Assert.Equal(0, await rdb.StaffPayrollPayments.CountAsync());
            Assert.True(await rdb.MoneyMovements.AnyAsync(m => m.Source == MoneySource.CommissionPayout && m.Amount == -320m));
        }

        // 11) Customer return of a sold unit (batch2Units[1]) MUST NOT reverse PurchaseNetPercent receipt commission!
        var stockItemForSale = batch2.Items.Items[1];
        var soldOrder = await retail.CompletedSaleAsync(RetailMoney.PaidSale(stockItemForSale, 10_500m));
        var custRet = await retail.Returns.CreateReturnAsync(
            new ReturnCreateRequest(soldOrder.Id, soldOrder.Items.Single().Id, batch2Units[1].Id, 10_500m, "Customer changed mind", ReturnCategory.NotReceived),
            Guid.NewGuid());
        await retail.Returns.InspectReturnAsync(custRet.Id, new ReturnInspectRequest("Used", "Restocked", custRet.RowVersion), Guid.NewGuid());

        var brokerStmtAfterCustomerReturn = (await manager.GetFromJsonAsync<CommissionStatementView>(
            $"{RetailBase}/commissions/beneficiaries/{brokerA.Id}/statement"))!;
        Assert.Equal(160m, brokerStmtAfterCustomerReturn.ReversedTotal); // unchanged!
        Assert.Equal(320m, brokerStmtAfterCustomerReturn.OutstandingTotal); // unchanged!

        // 12) Cost/profit redaction on agreements & beneficiary statement when caller lacks Inventory.ViewCosts!
        var redactedAgreements = (await noCost.GetFromJsonAsync<List<ItemCommissionAgreementView>>(
            $"{RetailBase}/commissions/agreements?purchaseLineId={lineId}"))!;
        Assert.Equal(4, redactedAgreements.Count);
        foreach (var ag in redactedAgreements)
        {
            if (CommissionRules.ExposesCostOrProfit(ag.Basis))
            {
                Assert.Null(ag.RatePercent);
                Assert.Contains("ratePercent", ag.RedactedFields ?? []);
            }
            else
            {
                Assert.Equal(75m, ag.FixedAmount);
            }
        }

        var redactedStmt = (await noCost.GetFromJsonAsync<CommissionStatementView>(
            $"{RetailBase}/commissions/beneficiaries/{brokerA.Id}/statement"))!;
        Assert.All(redactedStmt.Entries, e =>
        {
            Assert.Null(e.BasisAmount);
            Assert.Null(e.RatePercent);
            Assert.Contains("basisAmount", e.RedactedFields ?? []);
            Assert.Contains("ratePercent", e.RedactedFields ?? []);
        });

        // Only money physically received counts. Concurrent installments share the paid ceiling.
        using var collector = await AdminApiFactory.SignedInAsync(factory, collectorEmail);
        var path = $"{RetailBase}/commissions/beneficiaries/{brokerA.Id}/entries/{reviewReversal.Id}/recoveries";
        var firstReceipt = new CommissionRecoveryRequest(Guid.NewGuid(), cashAccount.Id, 60m, "Cash received");
        Assert.Equal(HttpStatusCode.Forbidden, (await TestSignIn.PostJsonAsync(manager, path, firstReceipt)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await TestSignIn.PostJsonAsync(collector, path, firstReceipt)).StatusCode);
        var opening = await retail.BalanceAsync();
        var response = await TestSignIn.PostJsonAsync(collector, path, firstReceipt,
            await AdminApiFactory.StepUpAsync(collector, factory, collectorEmail));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var receipt = await response.Content.ReadFromJsonAsync<CommissionRecoveryView>();
        Assert.Equal(firstReceipt.OperationId, receipt!.OperationId);
        Task<CommissionRecoveryView> Recover(CommissionRecoveryRequest r) =>
            retail.Commissions.RecoverAsync(brokerA.Id, reviewReversal.Id, r, collectorId);
        Assert.Equal(receipt, await Recover(firstReceipt));
        Assert.Equal(409, await RetailSales.StatusCodeAsync(() => Recover(firstReceipt with { Amount = 61m })));
        Assert.Equal(404, await RetailSales.StatusCodeAsync(() => retail.Commissions.RecoverAsync(employeeB.Id,
            reviewReversal.Id, firstReceipt, collectorId)));
        Assert.Equal(409, await RetailSales.StatusCodeAsync(() => retail.Commissions.RecoverAsync(brokerA.Id,
            reviewReversal.ReversedEntryId.Value, firstReceipt with { OperationId = Guid.NewGuid() }, collectorId)));
        var interim = await retail.Commissions.GetBeneficiaryStatementAsync(brokerA.Id, new(EntriesPageSize: 1));
        Assert.Equal((60m, 100m), (interim.RecoveredTotal, interim.PendingAfterPayoutReviewTotal));
        async Task<int> Finish()
        {
            try { await Recover(firstReceipt with { OperationId = Guid.NewGuid(), Amount = 100m }); return 200; }
            catch (RetailException e) { return e.StatusCode; }
        }
        var outcomes = await Task.WhenAll(Finish(), Finish());
        Assert.Equal([200, 409], outcomes.Order().ToArray());
        var final = await retail.Commissions.GetBeneficiaryStatementAsync(brokerA.Id, new(), includeCosts: false);
        Assert.Equal((160m, 0m, 160m), (final.RecoveredTotal, final.PendingAfterPayoutReviewTotal, final.ReversedTotal));
        Assert.Equal(brokerStmtAfterCustomerReturn.PayableBalance, final.PayableBalance);
        Assert.Equal(0m, final.Entries.Single(e => e.Id == reviewReversal.Id).RecoverableAmount);
        Assert.Equal(opening + 160m, await retail.BalanceAsync());
        await using var ledger = database.CreateRetailContext();
        Assert.Equal(2, await ledger.MoneyMovements.CountAsync(m => m.CommissionReversalId == reviewReversal.Id));
        Assert.Empty(await ledger.StaffPayrollPayments.ToListAsync());
    }
}
