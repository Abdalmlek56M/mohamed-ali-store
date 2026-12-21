using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Identity;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 03 Batch 3 (DEC-12 + DEC-15):
/// - DEC-12: multi-batch partial receiving, idempotency per batch, advance/trade-in applied once, cancel-remaining preserving earlier batches,
///   concurrent partial receives never exceeding ordered quantity, held excess-deposit and full-build guardrails, and legacy PG17 migration upgrade.
/// - DEC-15: optional Seller-to-Person link without auto-merge, candidate review report (exact/ambiguous/name-only/no-match),
///   additive IsSupplier flag without creating login/roles, phone change stability, idempotent re-link, reversible unlink, and zero auto-offset.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class PurchasingPartialReceivingAndPersonLinkTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string PurchasingBase = "/api/v1/admin/purchasing";

    [Fact]
    public async Task Purchasing_and_retail_contexts_have_no_pending_model_changes_and_legacy_received_orders_upgrade_cleanly()
    {
        var database = await fixture.CreateDatabaseAsync();
        var purchasingOpts = new DbContextOptionsBuilder<PurchasingDbContext>().UseNpgsql(database.ConnectionString).Options;
        var retailOpts = new DbContextOptionsBuilder<RetailDbContext>().UseNpgsql(database.ConnectionString).Options;

        await using (var pDb = new PurchasingDbContext(purchasingOpts))
            Assert.False(pDb.Database.HasPendingModelChanges(), "PurchasingDbContext has pending model changes.");
        await using (var rDb = new RetailDbContext(retailOpts))
            Assert.False(rDb.Database.HasPendingModelChanges(), "RetailDbContext has pending model changes.");

        // Upgrade test: create a fresh isolated database, migrate Purchasing ONLY to M58 and Retail ONLY to M77,
        // insert a legacy fully-received purchase (with prior DeductFromOwed of 1,500) + legacy PurchaseReceipt,
        // then migrate forward to M59 & M78 and verify exact backfill!
        var upgradeDb = await fixture.CreateDatabaseAsync();
        var upgradePurchOpts = new DbContextOptionsBuilder<PurchasingDbContext>().UseNpgsql(upgradeDb.ConnectionString).Options;
        var upgradeRetailOpts = new DbContextOptionsBuilder<RetailDbContext>().UseNpgsql(upgradeDb.ConnectionString).Options;

        var sellerId = Guid.CreateVersion7();
        var purchaseId = Guid.CreateVersion7();
        var line1Id = Guid.CreateVersion7();
        var line2Id = Guid.CreateVersion7();
        var receiptId = Guid.CreateVersion7();
        var actorId = Guid.CreateVersion7();

        await using (var pDb = new PurchasingDbContext(upgradePurchOpts))
        {
            await pDb.GetService<IMigrator>().MigrateAsync("20261218220000_M58_PurchaseBillPostingAndPayments");
            var emptyJson = "{}";
            await pDb.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO sellers (id, kind, name, phone, created_at_utc, updated_at_utc, row_version)
                VALUES ({sellerId}, 'Company', 'Legacy Supplier', '01098765432', NOW(), NOW(), 1);
                INSERT INTO purchases (id, code, seller_id, kind, keep_as_build, status, purchase_date, total, payment_method,
                    paid_amount, trade_in_value, pay_from_cash, remaining, received_at_utc, is_bill_posted, created_by_user_account_id,
                    created_at_utc, updated_at_utc, row_version)
                VALUES ({purchaseId}, 'PO-9001', {sellerId}, 'Parts', FALSE, 'Received', DATE '2026-11-01', 10000.00, 'Cash',
                    3000.00, 0.00, TRUE, 5500.00, NOW(), TRUE, {actorId}, NOW(), NOW(), 1);
                INSERT INTO purchase_lines (id, purchase_id, sort_order, model_name, condition, quantity, unit_cost, line_total, price,
                    is_hidden, has_box, specs)
                VALUES ({line1Id}, {purchaseId}, 0, 'Legacy CPU', 'New', 6, 1000.00, 6000.00, 1200.00, FALSE, TRUE, CAST({emptyJson} AS jsonb)),
                       ({line2Id}, {purchaseId}, 1, 'Legacy RAM', 'New', 4, 1000.00, 4000.00, 1200.00, FALSE, TRUE, CAST({emptyJson} AS jsonb));
                """);
            // Migrate forward to latest (M59)
            await pDb.Database.MigrateAsync();

            var upgraded = await pDb.Purchases.AsNoTracking().Include(p => p.Lines).SingleAsync(p => p.Id == purchaseId);
            Assert.Equal(PurchaseStatus.Received, upgraded.Status);
            Assert.Equal(10_000m, upgraded.ReceivedTotal);
            Assert.Equal(1_500m, upgraded.ReturnDeductedAmount);
            Assert.Equal(5_500m, upgraded.Remaining);
            Assert.All(upgraded.Lines, l =>
            {
                Assert.Equal(l.Quantity, l.ReceivedQuantity);
                Assert.Equal(0, l.CancelledQuantity);
                Assert.Equal(0, l.RemainingQuantity);
            });
        }

        await using (var rDb = new RetailDbContext(upgradeRetailOpts))
        {
            await rDb.GetService<IMigrator>().MigrateAsync("20261218180000_M77_OrderReturnsPartialUniqueIndex");
            await rDb.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO purchase_receipts (id, purchase_draft_id, received_by_user_account_id, received_at_utc, notes)
                VALUES ({receiptId}, {purchaseId}, {actorId}, NOW(), 'Legacy receipt');
                """);
            await rDb.Database.MigrateAsync();

            var upgradedReceipt = await rDb.Receipts.AsNoTracking().SingleAsync(r => r.Id == receiptId);
            Assert.Equal(1, upgradedReceipt.BatchNumber);
            Assert.Null(upgradedReceipt.IdempotencyKey);
        }
    }

    [Fact]
    public async Task Partial_receiving_handles_batches_idempotency_single_advance_and_cancel_remaining()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(50_000m, MoneyAccountKind.Cash);

        await AdminApiFactory.StaffAsync(database, "ops@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Finance.Disburse", "Inventory.ViewCosts", "Inventory.ViewSerials");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var client = await AdminApiFactory.SignedInAsync(factory, "ops@example.test");

        var seller = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest("Company", "Batch Supplier", "01033334444", null, null, null, null, null))).Content.ReadFromJsonAsync<SellerView>())!;

        // Acceptance Example 1: Order 100 units @ 100 EGP = 10,000, advance deposit = 2,000.
        // Receive 60 -> repeat same idempotency key -> receive 40 completes order, advance paid ONCE!
        var po1 = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, null, "Batch test",
                SellerPaymentMethod.Cash, 2000m, 0m, null,
                [new PurchaseLineRequest("SSD 512GB", "New", 100, 100m, 150m)],
                PayFromCash: true))).Content.ReadFromJsonAsync<PurchaseView>())!;
        var line1 = Assert.Single(po1.Lines);

        // Batch 1: receive 60 with idempotency key "batch-60"
        var b1Res = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po1.Id}/receive",
            new PurchaseReceiveRequest(po1.RowVersion, "batch-60", "First shipment",
                [new PurchaseReceiveLineRequest(line1.Id, 60)]));
        Assert.Equal(HttpStatusCode.OK, b1Res.StatusCode);
        var b1 = (await b1Res.Content.ReadFromJsonAsync<PurchaseReceived>())!;
        Assert.Equal(PurchaseStatus.PartiallyReceived, b1.Purchase.Status);
        Assert.Equal(6000m, b1.Purchase.ReceivedTotal);
        Assert.Equal(2000m, b1.Purchase.PaidAmount);
        Assert.Equal(4000m, b1.Purchase.Remaining); // 6,000 received - 2,000 deposit = 4,000 owed so far
        Assert.False(b1.Purchase.RequiresDisbursementOnReceipt); // Advance already applied on batch 1!
        var b1Line = Assert.Single(b1.Purchase.Lines);
        Assert.Equal((100, 60, 0, 40), (b1Line.Quantity, b1Line.ReceivedQuantity, b1Line.CancelledQuantity, b1Line.RemainingQuantity));
        Assert.Equal(48_000m, await retail.BalanceAsync()); // 50,000 - 2,000 ONCE
        Assert.Equal(60, (await retail.Units.ListUnitsAsync(null, null)).Count);

        // Whole-order cancel MUST be rejected once batch 1 is received!
        var badCancel = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po1.Id}/cancel",
            new PurchaseVersionRequest(b1.Purchase.RowVersion));
        Assert.Equal(HttpStatusCode.Conflict, badCancel.StatusCode);

        // Repeat EXACT same idempotency key "batch-60" -> adds 0 units, moves 0 money!
        var b1DupRes = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po1.Id}/receive",
            new PurchaseReceiveRequest(po1.RowVersion, "batch-60", "First shipment retry",
                [new PurchaseReceiveLineRequest(line1.Id, 60)]));
        Assert.Equal(HttpStatusCode.OK, b1DupRes.StatusCode);
        Assert.Equal(60, (await retail.Units.ListUnitsAsync(null, null)).Count);
        Assert.Equal(48_000m, await retail.BalanceAsync());

        // Batch 2: receive remaining 40 -> completes order, advance NOT repeated!
        var b2Res = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po1.Id}/receive",
            new PurchaseReceiveRequest(b1.Purchase.RowVersion, "batch-40", "Second shipment",
                [new PurchaseReceiveLineRequest(line1.Id, 40)]));
        Assert.Equal(HttpStatusCode.OK, b2Res.StatusCode);
        var b2 = (await b2Res.Content.ReadFromJsonAsync<PurchaseReceived>())!;
        Assert.Equal(PurchaseStatus.Received, b2.Purchase.Status);
        Assert.Equal(10_000m, b2.Purchase.ReceivedTotal);
        Assert.Equal(8_000m, b2.Purchase.Remaining); // 10,000 - 2,000 deposit
        Assert.Equal(2, b2.Purchase.ReceiptBatches!.Count);
        Assert.Single(b2.Purchase.Payments!); // Only 1 advance payment!
        Assert.Equal(48_000m, await retail.BalanceAsync());
        Assert.Equal(100, (await retail.Units.ListUnitsAsync(null, null)).Count);

        // Acceptance Example 2: Order 100 -> receive 60 (with serials on used subset / new lot) -> cancel remaining 40!
        var po2 = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, null, null,
                SellerPaymentMethod.Cash, 1000m, 0m, null,
                [new PurchaseLineRequest("Motherboard B550", "Used", 5, 2000m, 2600m)],
                PayFromCash: true))).Content.ReadFromJsonAsync<PurchaseView>())!;
        var line2 = Assert.Single(po2.Lines);

        var p2b1 = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po2.Id}/receive",
            new PurchaseReceiveRequest(po2.RowVersion, "po2-b1", null,
                [new PurchaseReceiveLineRequest(line2.Id, 3, ["SN-MB-1", "SN-MB-2", "SN-MB-3"])])))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        Assert.Equal(PurchaseStatus.PartiallyReceived, p2b1.Purchase.Status);
        Assert.Equal(6000m, p2b1.Purchase.ReceivedTotal);
        Assert.Equal(5000m, p2b1.Purchase.Remaining); // 6,000 - 1,000 paid

        var cancelRemRes = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po2.Id}/cancel-remaining",
            new PurchaseVersionRequest(p2b1.Purchase.RowVersion));
        Assert.Equal(HttpStatusCode.OK, cancelRemRes.StatusCode);
        var closed = (await cancelRemRes.Content.ReadFromJsonAsync<PurchaseView>())!;
        Assert.Equal(PurchaseStatus.Received, closed.Status);
        Assert.Equal(6000m, closed.ReceivedTotal);
        Assert.Equal(4000m, closed.CancelledTotal);
        Assert.Equal(5000m, closed.Remaining);
        Assert.NotNull(closed.CancelledRemainingAtUtc);
        var closedLine = Assert.Single(closed.Lines);
        Assert.Equal((5, 3, 2, 0), (closedLine.Quantity, closedLine.ReceivedQuantity, closedLine.CancelledQuantity, closedLine.RemainingQuantity));
        // Earlier 3 units and their serials remain intact in Retail!
        var mbUnits = (await retail.Units.ListUnitsAsync(null, null)).Where(u => u.Name == "Motherboard B550").ToList();
        Assert.Equal(3, mbUnits.Count);
        Assert.Equal(["SN-MB-1", "SN-MB-2", "SN-MB-3"], mbUnits.Select(u => u.SerialNumber!).OrderBy(s => s).ToArray());

        // Held guardrail: excess deposit > ReceivedTotal blocks cancel-remaining with 409 EXCESS_SETTLEMENT_ON_CANCEL_REMAINING!
        var po3 = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, null, null,
                SellerPaymentMethod.Cash, 7000m, 0m, null,
                [new PurchaseLineRequest("NVMe 1TB", "New", 10, 1000m, 1300m)],
                PayFromCash: true))).Content.ReadFromJsonAsync<PurchaseView>())!;
        var po3Line = Assert.Single(po3.Lines);
        var p3b1 = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po3.Id}/receive",
            new PurchaseReceiveRequest(po3.RowVersion, "po3-b1", null, [new PurchaseReceiveLineRequest(po3Line.Id, 6)])))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        Assert.Equal(6000m, p3b1.Purchase.ReceivedTotal);
        Assert.Equal(7000m, p3b1.Purchase.PaidAmount); // Deposit shown separately!
        Assert.Equal(0m, p3b1.Purchase.Remaining);
        var blockedCancelRem = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po3.Id}/cancel-remaining",
            new PurchaseVersionRequest(p3b1.Purchase.RowVersion));
        Assert.Equal(HttpStatusCode.Conflict, blockedCancelRem.StatusCode);
        using (var doc = JsonDocument.Parse(await blockedCancelRem.Content.ReadAsStringAsync()))
            Assert.Equal("EXCESS_SETTLEMENT_ON_CANCEL_REMAINING", doc.RootElement.GetProperty("code").GetString());

        // Held guardrail: KeepAsBuild rejects partial receipt!
        var buildPo = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.FullPc, true, "Build X", null, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("CPU X", "Used", 1, 3000m, 4000m), new PurchaseLineRequest("GPU X", "Used", 1, 5000m, 6500m)])))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var badBuildPartial = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{buildPo.Id}/receive",
            new PurchaseReceiveRequest(buildPo.RowVersion, "build-partial", null, [new PurchaseReceiveLineRequest(buildPo.Lines[0].Id, 1)]));
        Assert.Equal(HttpStatusCode.BadRequest, badBuildPartial.StatusCode);
    }

    [Fact]
    public async Task Concurrent_partial_receives_never_exceed_ordered_quantity()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var sellers = new SellerService(new Factory<PurchasingDbContext>(database.ConnectionString), TimeProvider.System);
        var purchases = new PurchaseService(new Factory<PurchasingDbContext>(database.ConnectionString), TimeProvider.System, RetailSales.BusinessZone);
        var receipts = new PurchaseReceiptTesting(database, purchases, retail).Create();
        var actor = Guid.NewGuid();

        var seller = await sellers.CreateAsync(new SellerRequest("Company", "Race Supplier", "01044445555", null, null, null, null, null));
        var po = await purchases.CreateAsync(new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, null, null,
            SellerPaymentMethod.Cash, 0m, 0m, null, [new PurchaseLineRequest("Mouse Pro", "New", 100, 50m, 80m)]), actor);
        var lineId = Assert.Single(po.Lines).Id;

        // Fire 2 concurrent partial receives each requesting 60 of 100 -> exactly 1 succeeds (60), 1 gets 409!
        var results = await Task.WhenAll(Enumerable.Range(0, 2).Select(async i =>
        {
            try
            {
                await receipts.ReceiveAsync(po.Id, actor,
                    request: new PurchaseReceiveRequest(null, $"race-key-{i}", null, [new PurchaseReceiveLineRequest(lineId, 60)]));
                return 200;
            }
            catch (PurchasingException ex)
            {
                return ex.StatusCode;
            }
        }));

        Assert.Equal(1, results.Count(c => c == 200));
        Assert.Equal(1, results.Count(c => c == 409));

        var after = await purchases.GetAsync(po.Id);
        Assert.Equal(PurchaseStatus.PartiallyReceived, after.Status);
        Assert.Equal(60, Assert.Single(after.Lines).ReceivedQuantity);
        Assert.Equal(40, Assert.Single(after.Lines).RemainingQuantity);
        Assert.Equal(60, (await retail.Units.ListUnitsAsync(null, null)).Count);
    }

    [Fact]
    public async Task Seller_person_link_review_and_explicit_linking_handles_no_account_existing_customer_shared_phone_phone_change_and_idempotency()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await AdminApiFactory.StaffAsync(database, "mgr@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods", "Inventory.ViewCosts");

        // Seed Identity persons:
        // 1) Customer with unique phone 01060000001
        // 2) Two distinct persons sharing phone 01060000002 (ambiguous!)
        // 3) Person with matching name only ("Name Only Match", different phone)
        var existingCustomerId = await CustomerAdminTests.CustomerAsync(database, "cust-supplier", "01060000001");
        Guid custPersonId;
        Guid sharedPerson1Id, sharedPerson2Id;
        await using (var idDb = database.CreateIdentityContext())
        {
            custPersonId = await idDb.UserAccounts.Where(u => u.Id == existingCustomerId).Select(u => u.PersonId).SingleAsync();
            var gen = new PersonCodeGenerator(idDb, TimeProvider.System, RetailSales.BusinessZone);
            sharedPerson1Id = (await gen.CreatePersonAsync(new Person { FullName = "Shared A", PhoneNumber = "01060000002", IsCustomer = true })).Id;
            sharedPerson2Id = (await gen.CreatePersonAsync(new Person { FullName = "Shared B", PhoneNumber = "+20 106 000 0002", IsCustomer = true })).Id;
            await gen.CreatePersonAsync(new Person { FullName = "Name Only Match", PhoneNumber = "01099990000", IsCustomer = true });
        }

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var client = await AdminApiFactory.SignedInAsync(factory, "mgr@example.test");

        var sNoAccount = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest("Person", "Standalone Supplier", "01060000099", null, null, null, null, null))).Content.ReadFromJsonAsync<SellerView>())!;
        var sExistingCust = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest("Person", "Customer Also Supplier", "01060000001", null, null, null, null, null))).Content.ReadFromJsonAsync<SellerView>())!;
        var sSharedPhone = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest("Person", "Shared Phone Supplier", "01060000002", null, null, null, null, null))).Content.ReadFromJsonAsync<SellerView>())!;
        var sNameOnly = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest("Person", "Name Only Match", "01060000003", null, null, null, null, null))).Content.ReadFromJsonAsync<SellerView>())!;

        // 1) Read-only candidate review report classifies all 4 accurately WITHOUT auto-linking or mutating anything!
        var report = (await (await client.GetAsync($"{PurchasingBase}/sellers/person-link-candidates"))
            .Content.ReadFromJsonAsync<SellerPersonLinkCandidatesReport>())!;
        Assert.Equal((4, 0, 4), (report.TotalSellers, report.LinkedCount, report.UnlinkedCount));
        Assert.Equal((1, 1, 1, 1), (report.ExactPhoneSingleMatchCount, report.AmbiguousSharedPhoneCount, report.NameOnlyCandidateCount, report.NoMatchCount));

        var exactItem = report.Items.Single(i => i.SellerId == sExistingCust.Id);
        Assert.Equal(SellerPersonMatchClassification.ExactPhoneSingleMatch, exactItem.Classification);
        Assert.Equal(custPersonId, Assert.Single(exactItem.Candidates).PersonId);

        var ambigItem = report.Items.Single(i => i.SellerId == sSharedPhone.Id);
        Assert.Equal(SellerPersonMatchClassification.AmbiguousSharedPhone, ambigItem.Classification);
        Assert.Equal(2, ambigItem.Candidates.Count);
        Assert.Contains(ambigItem.Candidates, c => c.PersonId == sharedPerson1Id);
        Assert.Contains(ambigItem.Candidates, c => c.PersonId == sharedPerson2Id);

        Assert.Equal(SellerPersonMatchClassification.NameOnlyCandidate, report.Items.Single(i => i.SellerId == sNameOnly.Id).Classification);
        Assert.Equal(SellerPersonMatchClassification.NoMatch, report.Items.Single(i => i.SellerId == sNoAccount.Id).Classification);

        // 2) Link seller with NO account via explicit CreateNewPerson=true -> creates Person (IsSupplier=true, NO login account, NO roles)!
        var createLinkRes = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers/{sNoAccount.Id}/link-person",
            new SellerLinkPersonRequest(CreateNewPerson: true, RowVersion: sNoAccount.RowVersion));
        Assert.Equal(HttpStatusCode.OK, createLinkRes.StatusCode);
        var createdLink = (await createLinkRes.Content.ReadFromJsonAsync<SellerPersonLinkResult>())!;
        Assert.True(createdLink.LinkedNow);
        Assert.True(createdLink.Person.IsSupplier);
        Assert.False(createdLink.Person.IsCustomer);
        Assert.False(createdLink.Person.IsEmployee);
        Assert.False(createdLink.Person.HasLoginAccount);
        Assert.Equal(createdLink.Person.PersonId, createdLink.Seller.PersonId);

        // Re-running link on already linked seller is idempotent -> creates ZERO duplicate Persons!
        var retryCreate = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers/{sNoAccount.Id}/link-person",
            new SellerLinkPersonRequest(CreateNewPerson: true))).Content.ReadFromJsonAsync<SellerPersonLinkResult>())!;
        Assert.False(retryCreate.LinkedNow);
        Assert.Equal(createdLink.Person.PersonId, retryCreate.Person.PersonId);

        // 3) Link seller matching existing customer -> additive IsSupplier=true while preserving IsCustomer=true & UserAccount!
        var custLinkRes = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers/{sExistingCust.Id}/link-person",
            new SellerLinkPersonRequest(PersonId: custPersonId, RowVersion: sExistingCust.RowVersion));
        Assert.Equal(HttpStatusCode.OK, custLinkRes.StatusCode);
        var custLink = (await custLinkRes.Content.ReadFromJsonAsync<SellerPersonLinkResult>())!;
        Assert.True(custLink.LinkedNow);
        Assert.True(custLink.Person.IsCustomer);
        Assert.True(custLink.Person.IsSupplier);
        Assert.True(custLink.Person.HasLoginAccount);

        // Idempotent re-run of explicit link to same PersonId
        var custLinkAgain = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers/{sExistingCust.Id}/link-person",
            new SellerLinkPersonRequest(PersonId: custPersonId))).Content.ReadFromJsonAsync<SellerPersonLinkResult>())!;
        Assert.False(custLinkAgain.LinkedNow);

        // Cannot link another seller to the SAME PersonId (409)!
        var dupPersonLink = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers/{sSharedPhone.Id}/link-person",
            new SellerLinkPersonRequest(PersonId: custPersonId));
        Assert.Equal(HttpStatusCode.Conflict, dupPersonLink.StatusCode);

        // 4) Phone change on linked seller preserves the stable PersonId link!
        var updatedSellerRes = await TestSignIn.SendJsonAsync(client, HttpMethod.Put, $"{PurchasingBase}/sellers/{sExistingCust.Id}",
            new SellerRequest("Person", "Customer Also Supplier", "01088887777", null, null, null, null, null, RowVersion: custLink.Seller.RowVersion));
        Assert.Equal(HttpStatusCode.OK, updatedSellerRes.StatusCode);
        var updatedSeller = (await updatedSellerRes.Content.ReadFromJsonAsync<SellerView>())!;
        Assert.Equal("01088887777", updatedSeller.Phone);
        Assert.Equal(custPersonId, updatedSeller.PersonId);

        // 5) Separation & zero auto-offset: shop owes seller 4,000 on a purchase, while customer places an order -> balances never net/offset!
        var po = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(sExistingCust.Id, PurchaseKind.Parts, false, null, null, null,
                SellerPaymentMethod.Cash, 0m, 0m, null, [new PurchaseLineRequest("PSU 750W", "New", 1, 4000m, 5500m)])))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/receive", new { });
        var item = await retail.PublishedItemAsync("Mouse Pad", 2, 500m, cost: 200m);
        var order = await retail.CheckoutAsync(RetailSales.Checkout([RetailSales.StockLine(item.Id)], OrderFulfillment.Pickup, phone: "01060000001"),
            RetailSales.Policy() with { UserAccountId = existingCustomerId });
        Assert.Equal(500m, order.Remaining); // Customer order balance untouched!
        var sellerProfile = (await (await client.GetAsync($"{PurchasingBase}/sellers/{sExistingCust.Id}/profile"))
            .Content.ReadFromJsonAsync<SellerProfileView>())!;
        Assert.Equal(4000m, sellerProfile.TotalOwed); // Supplier balance untouched!

        // 6) Reversible unlink preserves Person.IsSupplier & purchasing history!
        var unlinked = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers/{sExistingCust.Id}/unlink-person",
            new PurchaseVersionRequest(updatedSeller.RowVersion))).Content.ReadFromJsonAsync<SellerView>())!;
        Assert.Null(unlinked.PersonId);
        await using (var idDb = database.CreateIdentityContext())
        {
            var person = await idDb.Persons.AsNoTracking().SingleAsync(p => p.Id == custPersonId);
            Assert.True(person.IsSupplier);
            Assert.True(person.IsCustomer);
        }
    }

    private sealed class Factory<T>(string cs) : IDbContextFactory<T> where T : DbContext
    {
        public T CreateDbContext() => (T)Activator.CreateInstance(typeof(T), new DbContextOptionsBuilder<T>().UseNpgsql(cs).Options)!;
    }
}
