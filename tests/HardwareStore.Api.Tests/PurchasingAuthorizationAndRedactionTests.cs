using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using HardwareStore.Common.Domain;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 03 Batch 2 (DEC-13 + P03-BUG-04): separates view, receiving, bill posting, disbursement, and supplier refund inflow permissions;
/// verifies null-redaction (never 0) and anti-side-channel defenses across lists, details, receipts, supplier returns, profiles, and exports;
/// and validates BankTransfer, explicit MoneyAccountId matching, actual payment date, idempotent payments, and full-history return pagination/totals.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class PurchasingAuthorizationAndRedactionTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string PurchasingBase = "/api/v1/admin/purchasing";
    private const string RetailBase = "/api/v1/admin/retail";

    [Fact]
    public async Task Purchasing_db_context_has_no_pending_model_changes_after_migrations()
    {
        var database = await fixture.CreateDatabaseAsync();
        await using var db = new PurchasingDbContext(new DbContextOptionsBuilder<PurchasingDbContext>().UseNpgsql(database.ConnectionString).Options);
        Assert.False(db.Database.HasPendingModelChanges(), "PurchasingDbContext has pending model changes not captured in migrations/snapshot.");
    }

    [Fact]
    public async Task Receiving_bill_posting_disbursement_and_supplier_refund_inflow_are_strictly_separated()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(20_000m, MoneyAccountKind.Cash);
        await retail.FundAsync(15_000m, MoneyAccountKind.BankTransfer);
        var cashAccount = await retail.AccountAsync(MoneyAccountKind.Cash);
        var bankAccount = await retail.AccountAsync(MoneyAccountKind.BankTransfer);

        await AdminApiFactory.StaffAsync(database, "creator@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Inventory.ViewCosts", "Inventory.ViewSerials");
        await AdminApiFactory.StaffAsync(database, "receiver@example.test",
            "Purchasing.View", "Purchasing.ReceiveGoods");
        await AdminApiFactory.StaffAsync(database, "billposter@example.test",
            "Purchasing.View", "Purchasing.PostBill", "Inventory.ViewCosts");
        await AdminApiFactory.StaffAsync(database, "disburser@example.test",
            "Purchasing.View", "Finance.Disburse", "Inventory.ViewCosts");
        await AdminApiFactory.StaffAsync(database, "inflow@example.test",
            "Purchasing.View", "Purchasing.ReceiveGoods", "Finance.VerifyPayment", "Inventory.ViewCosts");
        await AdminApiFactory.StaffAsync(database, "custom@example.test",
            "Purchasing.View", "Purchasing.PostBill", "Finance.Disburse", "Inventory.ViewCosts");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var creator = await AdminApiFactory.SignedInAsync(factory, "creator@example.test");
        using var receiver = await AdminApiFactory.SignedInAsync(factory, "receiver@example.test");
        using var billPoster = await AdminApiFactory.SignedInAsync(factory, "billposter@example.test");
        using var disburser = await AdminApiFactory.SignedInAsync(factory, "disburser@example.test");
        using var inflow = await AdminApiFactory.SignedInAsync(factory, "inflow@example.test");
        using var custom = await AdminApiFactory.SignedInAsync(factory, "custom@example.test");

        // Create supplier and two drafts: (1) advance cash payment, (2) zero-advance unpaid draft backdated 10 days ago, (3) old stock PayFromCash=false.
        var sellerRes = await TestSignIn.PostJsonAsync(creator, $"{PurchasingBase}/sellers",
            new SellerRequest("Company", "Delta Tech", "01022223333", "29001010101010", null, null, null, null));
        Assert.Equal(HttpStatusCode.Created, sellerRes.StatusCode);
        var seller = (await sellerRes.Content.ReadFromJsonAsync<SellerView>())!;

        var advanceDraftRes = await TestSignIn.PostJsonAsync(creator, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, new DateOnly(2026, 10, 1), null,
                SellerPaymentMethod.Cash, 1000m, 0m, null, [new PurchaseLineRequest("RTX 4060", "Used", 1, 5000m, 6500m, SerialNumber: "SN-ADV-1")],
                PayFromCash: true));
        Assert.Equal(HttpStatusCode.Created, advanceDraftRes.StatusCode);
        var advanceDraft = (await advanceDraftRes.Content.ReadFromJsonAsync<PurchaseView>())!;
        Assert.True(advanceDraft.RequiresDisbursementOnReceipt);

        // 1) Receiving-only clerk CANNOT receive a draft with cash advance -> 403 structured denial, zero units, zero money moved!
        var blockedAdvance = await TestSignIn.PostJsonAsync(receiver, $"{PurchasingBase}/purchases/{advanceDraft.Id}/receive", new { });
        Assert.Equal(HttpStatusCode.Forbidden, blockedAdvance.StatusCode);
        using (var doc = JsonDocument.Parse(await blockedAdvance.Content.ReadAsStringAsync()))
        {
            Assert.Equal("PERMISSION_REQUIRED", doc.RootElement.GetProperty("code").GetString());
            Assert.Contains("Finance.Disburse", doc.RootElement.GetProperty("missingPermissions").EnumerateArray().Select(e => e.GetString()));
        }
        Assert.Empty(await retail.Units.ListUnitsAsync(null, null));
        Assert.Equal(20_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        // 2) Old stock (PayFromCash=false) CAN be received by receiving-only clerk with ZERO money movements!
        var oldStockDraft = (await (await TestSignIn.PostJsonAsync(creator, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, new DateOnly(2026, 9, 15), null,
                SellerPaymentMethod.Cash, 2000m, 0m, null, [new PurchaseLineRequest("Old SSD", "Used", 1, 2000m, 2600m, SerialNumber: "SN-OLD-1")],
                PayFromCash: false))).Content.ReadFromJsonAsync<PurchaseView>())!;
        Assert.False(oldStockDraft.RequiresDisbursementOnReceipt);
        var oldRecvRes = await TestSignIn.PostJsonAsync(receiver, $"{PurchasingBase}/purchases/{oldStockDraft.Id}/receive", new { });
        Assert.Equal(HttpStatusCode.OK, oldRecvRes.StatusCode);
        Assert.Equal(20_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        // 3) Unpaid draft (backdated PurchaseDate = 2026-10-01) received by receiving-only clerk -> IsBillPosted stays false!
        var backdatedDate = new DateOnly(2026, 10, 1);
        var creditDraft = (await (await TestSignIn.PostJsonAsync(creator, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, backdatedDate, null,
                SellerPaymentMethod.BankTransfer, 0m, 0m, null, [new PurchaseLineRequest("Ryzen 7", "Used", 1, 8000m, 10500m, SerialNumber: "SN-RYZ-1")],
                PayFromCash: true, MoneyAccountId: bankAccount.Id))).Content.ReadFromJsonAsync<PurchaseView>())!;
        var recvRes = await TestSignIn.PostJsonAsync(receiver, $"{PurchasingBase}/purchases/{creditDraft.Id}/receive", new { });
        Assert.Equal(HttpStatusCode.OK, recvRes.StatusCode);
        var receivedPayload = (await recvRes.Content.ReadFromJsonAsync<PurchaseReceived>())!;
        Assert.Equal(PurchaseStatus.Received, receivedPayload.Purchase.Status);
        Assert.False(receivedPayload.Purchase.IsBillPosted);
        // Receiving clerk lacks ViewCosts & ViewSerials -> redacted to null inside Receive response too!
        Assert.Null(receivedPayload.Purchase.Total);
        Assert.Null(receivedPayload.Purchase.Remaining);
        Assert.Null(Assert.Single(receivedPayload.Purchase.Lines).UnitCost);
        Assert.Null(Assert.Single(receivedPayload.Purchase.Lines).SerialNumber);
        Assert.Contains("total", receivedPayload.Purchase.RedactedFields!);

        // Receiving clerk CANNOT post bill or pay!
        Assert.Equal(HttpStatusCode.Forbidden, (await TestSignIn.PostJsonAsync(receiver,
            $"{PurchasingBase}/purchases/{creditDraft.Id}/post-bill", new PurchaseVersionRequest(receivedPayload.Purchase.RowVersion))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await TestSignIn.PostJsonAsync(receiver,
            $"{PurchasingBase}/purchases/{creditDraft.Id}/payments", new PurchasePaymentRequest(1000m, "Cash", receivedPayload.Purchase.RowVersion))).StatusCode);

        // 4) Disburse-only clerk CANNOT pay BEFORE bill is posted -> 403 BILL_POSTING_REQUIRED!
        var beforePostRes = await TestSignIn.PostJsonAsync(disburser, $"{PurchasingBase}/purchases/{creditDraft.Id}/payments",
            new PurchasePaymentRequest(3000m, PurchasePaymentMethod.BankTransfer, receivedPayload.Purchase.RowVersion, MoneyAccountId: bankAccount.Id));
        Assert.Equal(HttpStatusCode.Forbidden, beforePostRes.StatusCode);
        using (var doc = JsonDocument.Parse(await beforePostRes.Content.ReadAsStringAsync()))
            Assert.Equal("BILL_POSTING_REQUIRED", doc.RootElement.GetProperty("code").GetString());

        // 5) Bill-poster CANNOT pay, CAN post bill (and repeat post-bill is idempotent)!
        Assert.Equal(HttpStatusCode.Forbidden, (await TestSignIn.PostJsonAsync(billPoster,
            $"{PurchasingBase}/purchases/{creditDraft.Id}/payments", new PurchasePaymentRequest(3000m, "Cash", receivedPayload.Purchase.RowVersion))).StatusCode);
        var postRes = await TestSignIn.PostJsonAsync(billPoster, $"{PurchasingBase}/purchases/{creditDraft.Id}/post-bill",
            new PurchaseVersionRequest(receivedPayload.Purchase.RowVersion));
        Assert.Equal(HttpStatusCode.OK, postRes.StatusCode);
        var posted = (await postRes.Content.ReadFromJsonAsync<PurchaseView>())!;
        Assert.True(posted.IsBillPosted);
        Assert.NotNull(posted.BillPostedAtUtc);
        Assert.NotNull(posted.BillPostedByUserAccountId);
        // Idempotent second post-bill
        var postAgain = await TestSignIn.PostJsonAsync(billPoster, $"{PurchasingBase}/purchases/{creditDraft.Id}/post-bill",
            new PurchaseVersionRequest(posted.RowVersion));
        Assert.Equal(HttpStatusCode.OK, postAgain.StatusCode);

        // 6) Wrong account kind for BankTransfer (passing Cash account id) -> 400 BadRequest!
        var wrongKind = await TestSignIn.PostJsonAsync(disburser, $"{PurchasingBase}/purchases/{creditDraft.Id}/payments",
            new PurchasePaymentRequest(3000m, PurchasePaymentMethod.BankTransfer, posted.RowVersion, MoneyAccountId: cashAccount.Id));
        Assert.Equal(HttpStatusCode.BadRequest, wrongKind.StatusCode);

        // 7) Disburse-only clerk pays 3,000 via BankTransfer on explicit bankAccount + idempotency key!
        var pay1Res = await TestSignIn.PostJsonAsync(disburser, $"{PurchasingBase}/purchases/{creditDraft.Id}/payments",
            new PurchasePaymentRequest(3000m, PurchasePaymentMethod.BankTransfer, posted.RowVersion,
                MoneyAccountId: bankAccount.Id, Reference: "WIRE-001", Note: "Installment 1", IdempotencyKey: "pay-key-1"));
        Assert.Equal(HttpStatusCode.OK, pay1Res.StatusCode);
        var paid1 = (await pay1Res.Content.ReadFromJsonAsync<PurchaseView>())!;
        Assert.Equal(3000m, paid1.PaidAmount);
        Assert.Equal(5000m, paid1.Remaining);
        var paymentRow = Assert.Single(paid1.Payments!);
        Assert.Equal(PurchasePaymentMethod.BankTransfer, paymentRow.Method);
        Assert.Equal(bankAccount.Id, paymentRow.MoneyAccountId);
        Assert.Equal(3000m, paymentRow.Amount);
        Assert.Equal("WIRE-001", paymentRow.Reference);
        // Actual payment date is Cairo today — independent of backdated invoice PurchaseDate (2026-10-01)!
        var expectedToday = BusinessDay.Today(TimeProvider.System, RetailSales.BusinessZone);
        Assert.Equal(expectedToday, paymentRow.OccurredOn);
        Assert.NotEqual(backdatedDate, paymentRow.OccurredOn);
        Assert.Equal(12_000m, await retail.BalanceAsync(MoneyAccountKind.BankTransfer));

        // Repeating the exact same IdempotencyKey does NOT double-pay!
        var pay1Dup = await TestSignIn.PostJsonAsync(disburser, $"{PurchasingBase}/purchases/{creditDraft.Id}/payments",
            new PurchasePaymentRequest(3000m, PurchasePaymentMethod.BankTransfer, posted.RowVersion,
                MoneyAccountId: bankAccount.Id, IdempotencyKey: "pay-key-1"));
        Assert.Equal(HttpStatusCode.OK, pay1Dup.StatusCode);
        Assert.Equal(12_000m, await retail.BalanceAsync(MoneyAccountKind.BankTransfer));

        // 8) Insufficient balance returns 409 with machine-readable code INSUFFICIENT_ACCOUNT_BALANCE!
        await retail.Money.CreateAsync(new MoneyAccountRequest("Small Bank", MoneyAccountKind.BankTransfer, 500m, null, true, 10));
        var smallBank = (await retail.Money.ListAsync()).Single(a => a.Name == "Small Bank");
        var insuffRes = await TestSignIn.PostJsonAsync(disburser, $"{PurchasingBase}/purchases/{creditDraft.Id}/payments",
            new PurchasePaymentRequest(2000m, PurchasePaymentMethod.BankTransfer, paid1.RowVersion, MoneyAccountId: smallBank.Id));
        Assert.Equal(HttpStatusCode.Conflict, insuffRes.StatusCode);
        using (var doc = JsonDocument.Parse(await insuffRes.Content.ReadAsStringAsync()))
            Assert.Equal("INSUFFICIENT_ACCOUNT_BALANCE", doc.RootElement.GetProperty("code").GetString());

        // 9) Supplier return permissions:
        // - Receiving-only CANNOT do RefundToAccount (missing Finance.VerifyPayment) or DeductFromOwed (missing Purchasing.PostBill)!
        // - Disburser CANNOT do RefundToAccount (inflow is strictly separate from disbursement)!
        // - Inflow clerk (ReceiveGoods + VerifyPayment) CAN do RefundToAccount, CANNOT do DeductFromOwed!
        var receivedUnitId = receivedPayload.Items.Items.Single().Units.Single().Id;
        Assert.Equal(HttpStatusCode.Forbidden, (await TestSignIn.PostJsonAsync(receiver, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, creditDraft.Id, receivedUnitId, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.RefundToAccount, 500m, cashAccount.Id, "Defective", null))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await TestSignIn.PostJsonAsync(receiver, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, creditDraft.Id, receivedUnitId, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.DeductFromOwed, 500m, null, "Defective", null))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await TestSignIn.PostJsonAsync(disburser, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, creditDraft.Id, null, null, "Fee refund", null, ReturnCategory.Damaged,
                SupplierReturnSettlement.RefundToAccount, 500m, cashAccount.Id, "Fee refund", null))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await TestSignIn.PostJsonAsync(inflow, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, creditDraft.Id, receivedUnitId, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.DeductFromOwed, 500m, null, "Defective", null))).StatusCode);
        var refundOk = await TestSignIn.PostJsonAsync(inflow, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, creditDraft.Id, receivedUnitId, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.RefundToAccount, 1500m, cashAccount.Id, "Defective", null));
        Assert.Equal(HttpStatusCode.OK, refundOk.StatusCode);
        Assert.Equal(21_500m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        // 10) Dynamic permission revocation: revoke Finance.Disburse from custom role -> subsequent payment is immediately 403!
        var payCustomOk = await TestSignIn.PostJsonAsync(custom, $"{PurchasingBase}/purchases/{creditDraft.Id}/payments",
            new PurchasePaymentRequest(1000m, PurchasePaymentMethod.Cash, paid1.RowVersion, MoneyAccountId: cashAccount.Id));
        Assert.Equal(HttpStatusCode.OK, payCustomOk.StatusCode);
        var paid2 = (await payCustomOk.Content.ReadFromJsonAsync<PurchaseView>())!;

        await using (var idDb = database.CreateIdentityContext())
        {
            var role = await idDb.Roles.SingleAsync(r => r.Code == "custom@example.test-role");
            await idDb.RolePermissions.Where(rp => rp.RoleId == role.Id && rp.PermissionCode == "Finance.Disburse").ExecuteDeleteAsync();
            await idDb.Database.ExecuteSqlRawAsync("UPDATE authorization_state SET rbac_revision = rbac_revision + 1 WHERE id = 1");
        }
        using var customAfterRevoke = await AdminApiFactory.SignedInAsync(factory, "custom@example.test");
        var afterRevoke = await TestSignIn.PostJsonAsync(customAfterRevoke, $"{PurchasingBase}/purchases/{creditDraft.Id}/payments",
            new PurchasePaymentRequest(1000m, PurchasePaymentMethod.Cash, paid2.RowVersion, MoneyAccountId: cashAccount.Id));
        Assert.Equal(HttpStatusCode.Forbidden, afterRevoke.StatusCode);
    }

    [Fact]
    public async Task Costs_and_serials_are_redacted_as_null_never_zero_and_side_channels_and_exports_are_closed()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(10_000m, MoneyAccountKind.Cash);

        await AdminApiFactory.StaffAsync(database, "boss@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Finance.Disburse", "Finance.VerifyPayment", "Inventory.ViewCosts", "Inventory.ViewSerials");
        await AdminApiFactory.StaffAsync(database, "viewer@example.test", "Purchasing.View");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var boss = await AdminApiFactory.SignedInAsync(factory, "boss@example.test");
        using var viewer = await AdminApiFactory.SignedInAsync(factory, "viewer@example.test");

        // Create two sellers: "Alpha" (0 owed) and "Zebra" (9,000 owed). Without ViewCosts, sorting MUST be by Name (Alpha first, NOT Zebra)!
        var alpha = (await (await TestSignIn.PostJsonAsync(boss, $"{PurchasingBase}/sellers",
            new SellerRequest("Company", "Alpha Parts", "01011110001", null, null, null, null, null))).Content.ReadFromJsonAsync<SellerView>())!;
        var zebra = (await (await TestSignIn.PostJsonAsync(boss, $"{PurchasingBase}/sellers",
            new SellerRequest("Company", "Zebra Parts", "01011110002", null, null, null, null, null))).Content.ReadFromJsonAsync<SellerView>())!;

        var zebraDraft = (await (await TestSignIn.PostJsonAsync(boss, $"{PurchasingBase}/purchases",
            new PurchaseRequest(zebra.Id, PurchaseKind.Parts, false, null, null, null,
                SellerPaymentMethod.Cash, 1000m, 0m, null,
                [new PurchaseLineRequest("RTX 4070", "Used", 1, 10_000m, 13_000m, SerialNumber: "SN-SECRET-4070")],
                PayFromCash: true))).Content.ReadFromJsonAsync<PurchaseView>())!;
        Assert.True(zebraDraft.RequiresDisbursementOnReceipt);
        var received = (await (await TestSignIn.PostJsonAsync(boss, $"{PurchasingBase}/purchases/{zebraDraft.Id}/receive", new { }))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var unitId = received.Items.Items.Single().Units.Single().Id;

        // Also record a supplier return (DeductFromOwed 2,000) so supplier returns & exports have data!
        var retRes = await TestSignIn.PostJsonAsync(boss, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(zebra.Id, zebraDraft.Id, null, "MA-X", "RTX 4070", "SN-RET-4070", ReturnCategory.Damaged,
                SupplierReturnSettlement.DeductFromOwed, 2000m, null, "Partial rebate", null));
        Assert.Equal(HttpStatusCode.OK, retRes.StatusCode);

        // 1) Side-channel guards for viewer without Inventory.ViewCosts
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.GetAsync($"{PurchasingBase}/purchases/owed-summary")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.GetAsync($"{PurchasingBase}/purchases?owed=true")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.GetAsync($"{PurchasingBase}/sellers/summary?owed=true")).StatusCode);

        // 2) GET /purchases list & detail -> null (NEVER 0), RedactedFields populated, serial hidden
        var list = (await (await viewer.GetAsync($"{PurchasingBase}/purchases")).Content.ReadFromJsonAsync<PagedPurchaseList>())!;
        var listItem = Assert.Single(list.Items);
        Assert.Null(listItem.Total);
        Assert.Null(listItem.Remaining);
        Assert.Contains("total", listItem.RedactedFields!);

        var detail = (await (await viewer.GetAsync($"{PurchasingBase}/purchases/{zebraDraft.Id}")).Content.ReadFromJsonAsync<PurchaseView>())!;
        Assert.Null(detail.Total);
        Assert.Null(detail.PaidAmount);
        Assert.Null(detail.TradeInValue);
        Assert.Null(detail.Remaining);
        Assert.False(detail.RequiresDisbursementOnReceipt); // Already received & advance paid on batch 1
        Assert.Null(Assert.Single(detail.Lines).UnitCost);
        Assert.Null(Assert.Single(detail.Lines).LineTotal);
        Assert.Null(Assert.Single(detail.Lines).SerialNumber);
        Assert.Contains("serialNumber", Assert.Single(detail.Lines).RedactedFields!);
        Assert.Null(Assert.Single(detail.Payments!).Amount);

        // 3) GET /sellers/summary -> sorted alphabetically (Alpha before Zebra), totals null!
        var sellersSummary = (await (await viewer.GetAsync($"{PurchasingBase}/sellers/summary")).Content.ReadFromJsonAsync<SellerSummaryPage>())!;
        Assert.Null(sellersSummary.Summary.OwedSellers);
        Assert.Null(sellersSummary.Summary.TotalOwed);
        Assert.Equal(["Alpha Parts", "Zebra Parts"], sellersSummary.Items.Select(s => s.Name).ToArray());
        Assert.All(sellersSummary.Items, item =>
        {
            Assert.Null(item.TotalPurchased);
            Assert.Null(item.TotalPaid);
            Assert.Null(item.TotalOwed);
        });

        // Boss with ViewCosts sees Zebra first (higher owed) and exact numbers
        var bossSummary = (await (await boss.GetAsync($"{PurchasingBase}/sellers/summary")).Content.ReadFromJsonAsync<SellerSummaryPage>())!;
        Assert.Equal("Zebra Parts", bossSummary.Items[0].Name);
        Assert.Equal(7000m, bossSummary.Items[0].TotalOwed);

        // 4) GET /sellers/{id}/profile -> monetary totals null (counts intact)
        var viewerProfile = (await (await viewer.GetAsync($"{PurchasingBase}/sellers/{zebra.Id}/profile")).Content.ReadFromJsonAsync<SellerProfileView>())!;
        Assert.Null(viewerProfile.TotalPurchased);
        Assert.Null(viewerProfile.TotalPaid);
        Assert.Null(viewerProfile.TotalOwed);
        Assert.NotNull(viewerProfile.ReturnTotals);
        Assert.Equal(1, viewerProfile.ReturnTotals!.TotalCount);
        Assert.Null(viewerProfile.ReturnTotals.TotalAmount);
        Assert.Null(viewerProfile.ReturnTotals.DeductFromOwedTotal);

        // 5) GET /supplier-returns/units -> acquisitionCost is NULL (NEVER 0!), serial is null
        var units = (await (await viewer.GetAsync($"{RetailBase}/supplier-returns/units?purchaseId={zebraDraft.Id}")).Content.ReadFromJsonAsync<List<SupplierReturnUnitCandidate>>())!;
        var candidate = Assert.Single(units);
        Assert.Equal(unitId, candidate.UnitId);
        Assert.Null(candidate.AcquisitionCost);
        Assert.Null(candidate.SerialNumber);
        Assert.Contains("acquisitionCost", candidate.RedactedFields!);

        // 6) GET /supplier-returns & /supplier-returns/paged -> refundAmount & serialNumber null
        var pagedViewer = (await (await viewer.GetAsync($"{RetailBase}/supplier-returns/paged?sellerId={zebra.Id}")).Content.ReadFromJsonAsync<SupplierReturnPageView>())!;
        var retRow = Assert.Single(pagedViewer.Items);
        Assert.Null(retRow.RefundAmount);
        Assert.Null(retRow.SerialNumber);
        Assert.Null(pagedViewer.Totals.TotalAmount);

        // 7) Exports (purchases & supplier-returns): omit cost & serial columns for viewer, include them for boss!
        var viewerPurchasesCsv = await ReadCsvAsync(await viewer.GetAsync("/api/v1/admin/system/export/purchases?format=csv"));
        var bossPurchasesCsv = await ReadCsvAsync(await boss.GetAsync("/api/v1/admin/system/export/purchases?format=csv"));
        Assert.DoesNotContain("remaining", viewerPurchasesCsv.Split("\r\n")[0]);
        Assert.DoesNotContain("10000", viewerPurchasesCsv);
        Assert.Contains("remaining", bossPurchasesCsv.Split("\r\n")[0]);
        Assert.Contains("10000.00", bossPurchasesCsv);

        var viewerReturnsCsv = await ReadCsvAsync(await viewer.GetAsync("/api/v1/admin/system/export/supplier-returns?format=csv"));
        var bossReturnsCsv = await ReadCsvAsync(await boss.GetAsync("/api/v1/admin/system/export/supplier-returns?format=csv"));
        Assert.DoesNotContain("refund", viewerReturnsCsv.Split("\r\n")[0]);
        Assert.DoesNotContain("serial", viewerReturnsCsv.Split("\r\n")[0]);
        Assert.DoesNotContain("SN-RET-4070", viewerReturnsCsv);
        Assert.DoesNotContain("2000", viewerReturnsCsv);
        Assert.Contains("refund", bossReturnsCsv.Split("\r\n")[0]);
        Assert.Contains("serial", bossReturnsCsv.Split("\r\n")[0]);
        Assert.Contains("SN-RET-4070", bossReturnsCsv);
        Assert.Contains("2000.00", bossReturnsCsv);
    }

    [Fact]
    public async Task Supplier_returns_paged_and_seller_profile_return_full_history_totals_separated_by_settlement()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(5_000m, MoneyAccountKind.Cash);

        await AdminApiFactory.StaffAsync(database, "owner@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Finance.Disburse", "Finance.VerifyPayment", "Inventory.ViewCosts", "Inventory.ViewSerials");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var client = await AdminApiFactory.SignedInAsync(factory, "owner@example.test");

        var seller = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest("Trader", "Full History Supplier", "01055556666", null, null, null, null, null))).Content.ReadFromJsonAsync<SellerView>())!;
        var draft = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, null, null,
                SellerPaymentMethod.Cash, 0m, 0m, null, [new PurchaseLineRequest("RAM 16GB", "New", 10, 1000m, 1400m)]))).Content.ReadFromJsonAsync<PurchaseView>())!;
        await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{draft.Id}/receive", new { });

        // Post 5 supplier returns across all 3 settlement methods
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, draft.Id, null, null, "Item 1", null, ReturnCategory.Damaged,
                SupplierReturnSettlement.RefundToAccount, 1000m, null, "R1", null))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, draft.Id, null, null, "Item 2", null, ReturnCategory.Damaged,
                SupplierReturnSettlement.RefundToAccount, 500m, null, "R2", null))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, draft.Id, null, null, "Item 3", null, ReturnCategory.Warranty,
                SupplierReturnSettlement.DeductFromOwed, 2000m, null, "R3", null))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, draft.Id, null, null, "Item 4", null, ReturnCategory.Warranty,
                SupplierReturnSettlement.DeductFromOwed, 1500m, null, "R4", null))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, draft.Id, null, null, "Item 5", null, ReturnCategory.NotReceived,
                SupplierReturnSettlement.CreditNote, 3000m, null, "R5", null))).StatusCode);

        // Request page 1 with pageSize 2 -> Items has 2 rows, Total = 5, Totals has ALL 5 rows across all settlements!
        var page1 = (await (await client.GetAsync($"{RetailBase}/supplier-returns/paged?sellerId={seller.Id}&page=1&pageSize=2"))
            .Content.ReadFromJsonAsync<SupplierReturnPageView>())!;
        Assert.Equal(2, page1.Items.Count);
        Assert.Equal(5, page1.Total);
        Assert.Equal(5, page1.Totals.TotalCount);
        Assert.Equal(8000m, page1.Totals.TotalAmount);
        Assert.Equal((2, 1500m), (page1.Totals.RefundToAccountCount, page1.Totals.RefundToAccountTotal));
        Assert.Equal((2, 3500m), (page1.Totals.DeductFromOwedCount, page1.Totals.DeductFromOwedTotal));
        Assert.Equal((1, 3000m), (page1.Totals.CreditNoteCount, page1.Totals.CreditNoteTotal));

        // Seller profile carries the exact same full-history ReturnTotals and Remaining = 10,000 - 3,500 = 6,500!
        var profile = (await (await client.GetAsync($"{PurchasingBase}/sellers/{seller.Id}/profile"))
            .Content.ReadFromJsonAsync<SellerProfileView>())!;
        Assert.Equal(10_000m, profile.TotalPurchased);
        Assert.Equal(0m, profile.TotalPaid);
        Assert.Equal(6500m, profile.TotalOwed);
        Assert.Equal(page1.Totals.TotalAmount, profile.ReturnTotals!.TotalAmount);
        Assert.Equal(3500m, profile.ReturnTotals.DeductFromOwedTotal);
        Assert.Equal(3000m, profile.ReturnTotals.CreditNoteTotal);
    }

    [Fact]
    public async Task Buying_build_part_with_cash_payment_requires_finance_disburse()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(10_000m, MoneyAccountKind.Cash);
        var build = await retail.Assemblies.CreateAssemblyAsync(new AssemblyCreateRequest("Auth Build", []));

        await AdminApiFactory.StaffAsync(database, "builder-no-disburse@example.test",
            "Catalog.ManageProducts", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods", "Inventory.ViewCosts");
        await AdminApiFactory.StaffAsync(database, "builder-with-disburse@example.test",
            "Catalog.ManageProducts", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods", "Finance.Disburse", "Inventory.ViewCosts");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var noDisburse = await AdminApiFactory.SignedInAsync(factory, "builder-no-disburse@example.test");
        using var withDisburse = await AdminApiFactory.SignedInAsync(factory, "builder-with-disburse@example.test");

        var seller = (await (await TestSignIn.PostJsonAsync(noDisburse, $"{PurchasingBase}/sellers",
            new SellerRequest("Person", "Part Seller", "01077778888", null, null, null, null, null))).Content.ReadFromJsonAsync<SellerView>())!;

        var blocked = await TestSignIn.PostJsonAsync(noDisburse, $"{RetailBase}/assemblies/{build.Id}/parts/new",
            new AssemblyNewPartBody("Cooler", "New", 500m, 800m, build.RowVersion, SellerId: seller.Id, PaymentMethod: "Cash", PaidAmount: 500m, PayFromCash: true));
        Assert.Equal(HttpStatusCode.Forbidden, blocked.StatusCode);
        Assert.Equal(10_000m, await retail.BalanceAsync());

        var allowed = await TestSignIn.PostJsonAsync(withDisburse, $"{RetailBase}/assemblies/{build.Id}/parts/new",
            new AssemblyNewPartBody("Cooler", "New", 500m, 800m, build.RowVersion, SellerId: seller.Id, PaymentMethod: "Cash", PaidAmount: 500m, PayFromCash: true));
        Assert.Equal(HttpStatusCode.OK, allowed.StatusCode);
        Assert.Equal(9500m, await retail.BalanceAsync());
    }

    private static async Task<string> ReadCsvAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var bytes = await response.Content.ReadAsByteArrayAsync();
        return Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3);
    }

    private sealed record PagedPurchaseList(IReadOnlyList<PurchaseListItem> Items, int Page, int PageSize, int Total);
}
