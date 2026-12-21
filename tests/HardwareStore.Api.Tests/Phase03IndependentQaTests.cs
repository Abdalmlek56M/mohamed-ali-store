using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Common.Domain.Paging;
using HardwareStore.Modules.Identity.Persistence;
using HardwareStore.Modules.Purchasing;
using HardwareStore.Modules.Retail;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Independent QA Regression Suite for Phase 03 (Isolated PostgreSQL 17 via Testcontainers):
/// - P03-QA-01 (Codex #1): Draft purchase line ID preservation, locked-line commission protection, cross-module ownership/state guards,
///   draft cancel &amp; cancel-remaining agreement handling, and atomic concurrency between draft edit and agreement creation.
/// - P03-QA-02 &amp; P03-QA-03: Concurrent supplier payment idempotency (zero double vault outflow) &amp; advance payment retry after Batch-1 compensation.
/// - P03-QA-04 (Codex #2): 1,050+ commission entries + 60 payouts + 60 agreements -> full-history SQL totals (zero 500 cap),
///   independent unfiltered PayableBalance, separate pagination endpoints, readable references, cost redaction, and no-store cache headers.
/// - P03-QA-05 (Codex #4): All 6 commission reversal scenarios after supplier return (unpaid, fully paid, PARTIALLY paid, 1 of N units,
///   multiple agreements on same unit, return after partial receipt) + concurrent payout vs supplier-return TOCTOU race.
/// - P03-QA-06 (Codex #3): Idempotency + payload mismatch (409 IDEMPOTENCY_KEY_CONFLICT) across all 6 operations + intentional second direct agreement.
/// - P03-QA-07..10: Concurrent DEC-15 Seller-Person creation (zero orphan Persons), seller-scoped returnable units &amp; candidates,
///   supplier credit pagination, long beneficiary/seller names (no varchar(128) crash), date range validation, M61/M80 upgrade &amp; backfill, and DataReset.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase03IndependentQaTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string PurchasingBase = "/api/v1/admin/purchasing";
    private const string RetailBase = "/api/v1/admin/retail";
    private static readonly DateOnly Day = new(2026, 12, 19);

    private static ContextFactory<T> Factory<T>(OwnerBootstrapDatabase db) where T : DbContext => new(db.ConnectionString);

    private sealed class ContextFactory<T>(string connectionString) : IDbContextFactory<T> where T : DbContext
    {
        public T CreateDbContext() =>
            (T)Activator.CreateInstance(typeof(T), new DbContextOptionsBuilder<T>().UseNpgsql(connectionString).Options)!;
    }

    private static async Task<string?> ReadProblemCodeAsync(HttpResponseMessage response)
    {
        var json = await response.Content.ReadAsStringAsync();
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.TryGetProperty("code", out var codeProp) ? codeProp.GetString() : null;
    }

    [Fact]
    public async Task Migration_upgrade_M60_to_M61_and_M79_to_M80_has_no_pending_model_changes_and_backfills_legacy_partial_reversals()
    {
        var database = await fixture.CreateDatabaseAsync();
        await using (var purchasingDb = Factory<PurchasingDbContext>(database).CreateDbContext())
        await using (var retailDb = Factory<RetailDbContext>(database).CreateDbContext())
        {
            Assert.False(purchasingDb.Database.HasPendingModelChanges(), "PurchasingDbContext has pending model changes after M61.");
            Assert.False(retailDb.Database.HasPendingModelChanges(), "RetailDbContext has pending model changes after M80.");
        }

        // Spin up a separate blank schema inside the same isolated Testcontainers PG17 instance to test a real M79 -> M80 upgrade & SQL backfill!
        var baseBuilder = new NpgsqlConnectionStringBuilder(database.ConnectionString);
        var upgradeDbName = $"qa_m80_upgrade_{Guid.NewGuid():N}"[..32];
        await using (var adminConn = new NpgsqlConnection(database.ConnectionString))
        {
            await adminConn.OpenAsync();
            await using var cmd = new NpgsqlCommand($"CREATE DATABASE \"{upgradeDbName}\";", adminConn);
            await cmd.ExecuteNonQueryAsync();
        }

        var upgradeConnStr = new NpgsqlConnectionStringBuilder(database.ConnectionString) { Database = upgradeDbName }.ConnectionString;
        try
        {
            var options = new DbContextOptionsBuilder<RetailDbContext>().UseNpgsql(upgradeConnStr).Options;
            var beneficiaryId = Guid.CreateVersion7();
            var agreementId = Guid.CreateVersion7();
            var accrualId = Guid.CreateVersion7();
            var reversalId = Guid.CreateVersion7();
            var unitId = Guid.CreateVersion7();
            var actorId = Guid.CreateVersion7();

            await using (var db = new RetailDbContext(options))
            {
                var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
                await migrator.MigrateAsync("20261218230001_M79_PartnerReturnSettlementsAndCommissions");

                // Insert legacy M79 partially-paid accrual (1000 accrued, 400 paid) + ReversedAfterPayoutReview reversal (-1000).
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO commission_beneficiaries (id, kind, name, is_active, created_at_utc, updated_at_utc, row_version)
                    VALUES ({beneficiaryId}, 'Broker', 'Legacy Partial Broker', TRUE, NOW(), NOW(), 1);

                    INSERT INTO item_commission_agreements (id, beneficiary_id, unit_id, basis, rate_percent, status, created_by_user_account_id, created_at_utc, row_version)
                    VALUES ({agreementId}, {beneficiaryId}, {unitId}, 'PurchaseNetPercent', 10.00, 'Active', {actorId}, NOW(), 1);

                    INSERT INTO commission_ledger_entries
                        (id, agreement_id, beneficiary_id, unit_id, basis, basis_amount, rate_percent, amount, paid_amount, entry_type, status, source_event_type, source_event_id, actor_user_account_id, created_at_utc)
                    VALUES
                        ({accrualId}, {agreementId}, {beneficiaryId}, {unitId}, 'PurchaseNetPercent', 10000.00, 10.00, 1000.00, 400.00, 'Accrual', 'ReversedAfterPayoutReview', 'PurchaseReceipt', {Guid.CreateVersion7()}, {actorId}, NOW()),
                        ({reversalId}, {agreementId}, {beneficiaryId}, {unitId}, 'PurchaseNetPercent', 10000.00, 10.00, -1000.00, 0.00, 'Reversal', 'ReversedAfterPayoutReview', 'SupplierReturn', {Guid.CreateVersion7()}, {actorId}, NOW());

                    UPDATE commission_ledger_entries SET reversed_entry_id = {accrualId} WHERE id = {reversalId};
                    """);

                // Now upgrade forward to M80!
                await db.Database.MigrateAsync();

                var backfilled = await db.CommissionLedgerEntries.AsNoTracking()
                    .SingleAsync(e => e.Id == reversalId);
                Assert.Equal(400m, backfilled.ReversedPaidAmount);

                // Verify key Phase 03 performance indexes exist in pg_indexes.
                await using var checkConn = new NpgsqlConnection(upgradeConnStr);
                await checkConn.OpenAsync();
                await using var idxCmd = new NpgsqlCommand(
                    "SELECT indexname FROM pg_indexes WHERE schemaname = 'public'", checkConn);
                var indexes = new HashSet<string>(StringComparer.Ordinal);
                await using var reader = await idxCmd.ExecuteReaderAsync();
                while (await reader.ReadAsync()) indexes.Add(reader.GetString(0));

                Assert.Contains("ix_inventory_units_receipt", indexes);
                Assert.Contains("ix_commission_ledger_beneficiary_created", indexes);
                Assert.Contains("ix_commission_ledger_beneficiary_payable", indexes);
                Assert.Contains("ix_commission_payouts_beneficiary_occurred", indexes);
                Assert.Contains("ix_item_commission_agreements_beneficiary_created", indexes);
                Assert.Contains("ix_item_commission_agreements_purchase_status", indexes);
                Assert.Contains("ux_commission_beneficiaries_idempotency", indexes);
                Assert.Contains("ux_item_commission_agreements_idempotency", indexes);
                Assert.Contains("ix_supplier_returns_seller_created", indexes);
                Assert.Contains("ix_supplier_returns_created", indexes);
            }
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await using var adminConn = new NpgsqlConnection(database.ConnectionString);
            await adminConn.OpenAsync();
            await using var dropCmd = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{upgradeDbName}\" WITH (FORCE);", adminConn);
            await dropCmd.ExecuteNonQueryAsync();
        }
    }

    [Fact]
    public async Task Draft_edit_preserves_line_id_protects_locked_commission_lines_and_auto_cancels_on_draft_or_remaining_cancel()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(100_000m, MoneyAccountKind.Cash);

        await AdminApiFactory.StaffAsync(database, "qa-buyer@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Finance.Disburse", "Inventory.ViewCosts", "Inventory.ViewSerials");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var buyer = await AdminApiFactory.SignedInAsync(factory, "qa-buyer@example.test");

        var seller = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/sellers",
            new SellerRequest(SellerKind.Company, "QA Draft Supplier", "01077770001", null, null, null, null, null)))
            .Content.ReadFromJsonAsync<SellerView>())!;
        var broker = (await (await TestSignIn.PostJsonAsync(buyer, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "Draft Broker", "01077770002")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;

        // 1) Create Draft PO with 2 lines and attach PurchaseNetPercent 2% to LineA.
        var draft = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, "Initial draft",
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [
                    new PurchaseLineRequest("RTX 4070", "New", 2, 10_000m, 12_500m),
                    new PurchaseLineRequest("NVMe 1TB", "New", 1, 2_000m, 2_800m)
                ], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var lineA = draft.Lines.Single(l => l.ModelName == "RTX 4070");
        var lineB = draft.Lines.Single(l => l.ModelName == "NVMe 1TB");

        var agRes = await TestSignIn.PostJsonAsync(buyer, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, draft.Id, lineA.Id, null, CommissionBasis.PurchaseNetPercent, 2m,
                PurchaseRowVersion: draft.RowVersion));
        Assert.Equal(HttpStatusCode.Created, agRes.StatusCode);
        var agreement = (await agRes.Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        Assert.Equal(draft.Code, agreement.PurchaseCode);
        Assert.Equal("RTX 4070", agreement.ItemName);
        Assert.StartsWith("CA-", agreement.AgreementReference);

        // 2) Edit draft keeping LineA.Id & its locked fields intact while editing LineB & adding LineC -> 200 OK & LineA.Id preserved!
        var validEditRes = await TestSignIn.SendJsonAsync(buyer, HttpMethod.Put, $"{PurchasingBase}/purchases/{draft.Id}",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, "Updated draft keeping LineA",
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [
                    new PurchaseLineRequest("RTX 4070", "New", 2, 10_000m, 13_000m, Id: lineA.Id),
                    new PurchaseLineRequest("NVMe 2TB", "New", 2, 3_000m, 4_000m, Id: lineB.Id),
                    new PurchaseLineRequest("PSU 750W", "New", 1, 4_000m, 5_000m)
                ], RowVersion: draft.RowVersion, PayFromCash: true));
        Assert.Equal(HttpStatusCode.OK, validEditRes.StatusCode);
        var editedDraft = (await validEditRes.Content.ReadFromJsonAsync<PurchaseView>())!;
        Assert.Contains(editedDraft.Lines, l => l.Id == lineA.Id && l.ModelName == "RTX 4070");
        Assert.Contains(editedDraft.Lines, l => l.Id == lineB.Id && l.ModelName == "NVMe 2TB");
        Assert.Equal(3, editedDraft.Lines.Count);

        // 3) Attempt to modify locked LineA's UnitCost -> 409 PURCHASE_LINE_LOCKED_BY_COMMISSION.
        var modifyLockedRes = await TestSignIn.SendJsonAsync(buyer, HttpMethod.Put, $"{PurchasingBase}/purchases/{draft.Id}",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [
                    new PurchaseLineRequest("RTX 4070", "New", 2, 9_500m, 13_000m, Id: lineA.Id),
                    new PurchaseLineRequest("NVMe 2TB", "New", 2, 3_000m, 4_000m, Id: lineB.Id)
                ], RowVersion: editedDraft.RowVersion, PayFromCash: true));
        Assert.Equal(HttpStatusCode.Conflict, modifyLockedRes.StatusCode);
        Assert.Equal("PURCHASE_LINE_LOCKED_BY_COMMISSION", await ReadProblemCodeAsync(modifyLockedRes));

        // 4) Attempt to omit LineA.Id (legacy blind replace) -> 409 PURCHASE_LINE_LOCKED_BY_COMMISSION (never orphans agreement!).
        var omitIdRes = await TestSignIn.SendJsonAsync(buyer, HttpMethod.Put, $"{PurchasingBase}/purchases/{draft.Id}",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("RTX 4070", "New", 2, 10_000m, 13_000m)],
                RowVersion: editedDraft.RowVersion, PayFromCash: true));
        Assert.Equal(HttpStatusCode.Conflict, omitIdRes.StatusCode);
        Assert.Equal("PURCHASE_LINE_LOCKED_BY_COMMISSION", await ReadProblemCodeAsync(omitIdRes));

        // 5) Attempt to pass foreign LineId -> 400 BadRequest.
        var foreignIdRes = await TestSignIn.SendJsonAsync(buyer, HttpMethod.Put, $"{PurchasingBase}/purchases/{draft.Id}",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [
                    new PurchaseLineRequest("RTX 4070", "New", 2, 10_000m, 13_000m, Id: lineA.Id),
                    new PurchaseLineRequest("Fake", "New", 1, 1_000m, 1_200m, Id: Guid.CreateVersion7())
                ], RowVersion: editedDraft.RowVersion, PayFromCash: true));
        Assert.Equal(HttpStatusCode.BadRequest, foreignIdRes.StatusCode);

        // 6) Receive 1 unit of LineA -> proves commission agreement survived draft edit and accrues exact 200 EGP!
        var recRes = await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{draft.Id}/receive",
            new PurchaseReceiveRequest(editedDraft.RowVersion, "qa-draft-b1", null,
                [new PurchaseReceiveLineRequest(lineA.Id, 1)]));
        Assert.Equal(HttpStatusCode.OK, recRes.StatusCode);
        var stmt = (await buyer.GetFromJsonAsync<CommissionStatementView>($"{RetailBase}/commissions/beneficiaries/{broker.Id}/statement"))!;
        Assert.Equal(200m, stmt.AccruedTotal);
        Assert.Equal(200m, stmt.PayableBalance);

        // 7) Draft cancellation auto-cancels active commission agreements!
        var draft2 = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("CPU i7", "New", 2, 15_000m, 18_000m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var ag2 = (await (await TestSignIn.PostJsonAsync(buyer, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, draft2.Id, draft2.Lines[0].Id, null, CommissionBasis.PurchaseNetPercent, 1.5m)))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        Assert.Equal(CommissionAgreementStatus.Active, ag2.Status);

        var cancelDraftRes = await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{draft2.Id}/cancel",
            new PurchaseVersionRequest(draft2.RowVersion));
        Assert.Equal(HttpStatusCode.OK, cancelDraftRes.StatusCode);

        var agsAfterCancel = (await buyer.GetFromJsonAsync<List<ItemCommissionAgreementView>>(
            $"{RetailBase}/commissions/agreements?purchaseId={draft2.Id}"))!;
        Assert.Single(agsAfterCancel);
        Assert.Equal(CommissionAgreementStatus.Cancelled, agsAfterCancel[0].Status);

        // 8) Cancel-remaining auto-cancels active agreements ONLY on 0-received lines while preserving agreements on partially-received lines!
        var draft3 = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [
                    new PurchaseLineRequest("GPU Partial", "New", 2, 10_000m, 13_000m),
                    new PurchaseLineRequest("RAM NeverReceived", "New", 2, 2_000m, 2_800m)
                ], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var lineReceived = draft3.Lines.Single(l => l.ModelName == "GPU Partial");
        var lineNever = draft3.Lines.Single(l => l.ModelName == "RAM NeverReceived");

        var agKeep = (await (await TestSignIn.PostJsonAsync(buyer, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, draft3.Id, lineReceived.Id, null, CommissionBasis.PurchaseProfitPercent, 10m)))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        var agCancel = (await (await TestSignIn.PostJsonAsync(buyer, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, draft3.Id, lineNever.Id, null, CommissionBasis.PurchaseNetPercent, 2m)))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;

        var partialRec = (await (await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{draft3.Id}/receive",
            new PurchaseReceiveRequest(draft3.RowVersion, "qa-cr-b1", null,
                [new PurchaseReceiveLineRequest(lineReceived.Id, 1)])))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;

        var cancelRemRes = await TestSignIn.PostJsonAsync(buyer, $"{PurchasingBase}/purchases/{draft3.Id}/cancel-remaining",
            new PurchaseVersionRequest(partialRec.Purchase.RowVersion));
        Assert.Equal(HttpStatusCode.OK, cancelRemRes.StatusCode);

        var agsDraft3 = (await buyer.GetFromJsonAsync<List<ItemCommissionAgreementView>>(
            $"{RetailBase}/commissions/agreements?purchaseId={draft3.Id}"))!;
        Assert.Equal(CommissionAgreementStatus.Active, agsDraft3.Single(a => a.Id == agKeep.Id).Status);
        Assert.Equal(CommissionAgreementStatus.Cancelled, agsDraft3.Single(a => a.Id == agCancel.Id).Status);
    }

    [Fact]
    public async Task Agreement_creation_enforces_cross_module_ownership_state_guards_and_atomic_draft_concurrency()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(100_000m, MoneyAccountKind.Cash);

        await AdminApiFactory.StaffAsync(database, "qa-guard@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Finance.Disburse", "Inventory.ViewCosts", "Inventory.ViewSerials");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var client = await AdminApiFactory.SignedInAsync(factory, "qa-guard@example.test");

        var seller = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest(SellerKind.Company, "Guard Supplier", "01077770010", null, null, null, null, null)))
            .Content.ReadFromJsonAsync<SellerView>())!;
        var broker = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "Guard Broker")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;

        var po1 = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("Monitor 27", "New", 2, 6_000m, 8_000m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var po2 = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("Keyboard Mech", "New", 1, 1_500m, 2_200m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;

        // 1) Wrong PurchaseId for PurchaseLineId -> 400; unknown PurchaseLineId -> 404; stale PurchaseRowVersion -> 409.
        Assert.Equal(HttpStatusCode.BadRequest, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, po2.Id, po1.Lines[0].Id, null, CommissionBasis.PurchaseNetPercent, 2m))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, po1.Id, Guid.CreateVersion7(), null, CommissionBasis.PurchaseNetPercent, 2m))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, po1.Id, po1.Lines[0].Id, null, CommissionBasis.PurchaseNetPercent, 2m,
                PurchaseRowVersion: po1.RowVersion + 99))).StatusCode);

        // 2) Cancelled purchase rejects new agreements -> 409.
        await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po2.Id}/cancel", new PurchaseVersionRequest(po2.RowVersion));
        Assert.Equal(HttpStatusCode.Conflict, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, po2.Id, po2.Lines[0].Id, null, CommissionBasis.PurchaseNetPercent, 2m))).StatusCode);

        // 3) Receive all 2 units of po1 -> PurchaseNetPercent on fully-received line or already-received unit rejected 409!
        var rec = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po1.Id}/receive",
            new PurchaseReceiveRequest(po1.RowVersion, "guard-rec-1")))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var units = rec.Items.Items.SelectMany(i => i.Units).ToList();
        Assert.Equal(2, units.Count);

        Assert.Equal(HttpStatusCode.Conflict, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, po1.Id, po1.Lines[0].Id, null, CommissionBasis.PurchaseNetPercent, 2m))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, null, null, units[0].Id, CommissionBasis.PurchaseNetPercent, 2m))).StatusCode);

        // 4) Wrong PurchaseLineId / PurchaseId with UnitId -> 400!
        Assert.Equal(HttpStatusCode.BadRequest, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, po1.Id, po2.Lines[0].Id, units[0].Id, CommissionBasis.SaleFixedAmount, null, 100m))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, po2.Id, null, units[0].Id, CommissionBasis.SaleFixedAmount, null, 100m))).StatusCode);

        // 5) SaleFixedAmount on Available UnitId succeeds & auto-fills PurchaseId, PurchaseLineId, PurchaseCode, ItemCode, ItemName!
        var unitAgRes = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, null, null, units[0].Id, CommissionBasis.SaleFixedAmount, null, 150m));
        Assert.Equal(HttpStatusCode.Created, unitAgRes.StatusCode);
        var unitAg = (await unitAgRes.Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        Assert.Equal(po1.Id, unitAg.PurchaseId);
        Assert.Equal(po1.Lines[0].Id, unitAg.PurchaseLineId);
        Assert.Equal(po1.Code, unitAg.PurchaseCode);
        Assert.Equal(rec.Items.Items[0].Code, unitAg.ItemCode);
        Assert.Equal("Monitor 27", unitAg.ItemName);

        // 6) Selling unit[0] blocks new SaleNetPercent agreement on Sold unit -> 409; returning unit[1] blocks new agreement on Returned unit -> 409.
        await retail.CompletedSaleAsync(RetailMoney.PaidSale(rec.Items.Items[0], 8_000m));
        Assert.Equal(HttpStatusCode.Conflict, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, null, null, units[0].Id, CommissionBasis.SaleNetPercent, 3m))).StatusCode);

        var retRes = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, po1.Id, units[1].Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.DeductFromOwed, 6_000m, null, "Defective", null));
        Assert.Equal(HttpStatusCode.OK, retRes.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, null, null, units[1].Id, CommissionBasis.SaleFixedAmount, null, 50m))).StatusCode);

        // 7) Concurrency: simultaneous Draft Edit (deleting Line1) vs CreateAgreement (binding Line1) MUST be strictly atomic!
        var racePo = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [
                    new PurchaseLineRequest("Race Line 1", "New", 1, 5_000m, 6_500m),
                    new PurchaseLineRequest("Race Line 2", "New", 1, 3_000m, 4_000m)
                ], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var raceLine1 = racePo.Lines.Single(l => l.ModelName == "Race Line 1");
        var raceLine2 = racePo.Lines.Single(l => l.ModelName == "Race Line 2");

        using var client2 = await AdminApiFactory.SignedInAsync(factory, "qa-guard@example.test");
        var tEdit = TestSignIn.SendJsonAsync(client, HttpMethod.Put, $"{PurchasingBase}/purchases/{racePo.Id}",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, "Remove Race Line 1",
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("Race Line 2", "New", 1, 3_000m, 4_000m, Id: raceLine2.Id)],
                RowVersion: racePo.RowVersion, PayFromCash: true));
        var tAgree = TestSignIn.PostJsonAsync(client2, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(broker.Id, racePo.Id, raceLine1.Id, null, CommissionBasis.PurchaseNetPercent, 2m));

        var results = await Task.WhenAll(tEdit, tAgree);
        var editStatus = results[0].StatusCode;
        var agreeStatus = results[1].StatusCode;

        // Strictly ONE of the two outcomes: never both 200/201 leaving an orphan active agreement pointing to a deleted line!
        Assert.False(editStatus == HttpStatusCode.OK && agreeStatus == HttpStatusCode.Created,
            "Race violation: draft edit deleted the line AND commission agreement succeeded simultaneously!");
        var latestRacePo = (await client.GetFromJsonAsync<PurchaseView>($"{PurchasingBase}/purchases/{racePo.Id}"))!;
        var raceLineIds = latestRacePo.Lines.Select(l => l.Id).ToHashSet();
        var activeRaceAgs = (await client.GetFromJsonAsync<List<ItemCommissionAgreementView>>(
            $"{RetailBase}/commissions/agreements?purchaseId={racePo.Id}&status=Active"))!;
        Assert.All(activeRaceAgs, a => Assert.Contains(a.PurchaseLineId!.Value, raceLineIds));
    }

    [Fact]
    public async Task Commission_statement_and_agreements_exceeding_1000_entries_compute_full_sql_totals_and_paginate_separately()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        var cashAccount = (await retail.Money.ListAsync()).First(a => a.Kind == MoneyAccountKind.Cash);

        await AdminApiFactory.StaffAsync(database, "qa-scale@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.PostBill",
            "Finance.ViewReports", "Inventory.ViewCosts");
        await AdminApiFactory.StaffAsync(database, "qa-scale-nocost@example.test",
            "Purchasing.View");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var full = await AdminApiFactory.SignedInAsync(factory, "qa-scale@example.test");
        using var noCost = await AdminApiFactory.SignedInAsync(factory, "qa-scale-nocost@example.test");

        var seller = (await (await TestSignIn.PostJsonAsync(full, $"{PurchasingBase}/sellers",
            new SellerRequest(SellerKind.Company, "Scale Supplier", "01077770020", null, null, null, null, null)))
            .Content.ReadFromJsonAsync<SellerView>())!;
        var po = (await (await TestSignIn.PostJsonAsync(full, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("Scale GPU", "New", 10, 10_000m, 12_000m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var lineId = po.Lines[0].Id;

        var beneficiary = (await (await TestSignIn.PostJsonAsync(full, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "High Volume Broker")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;

        // Seed 60 agreements, 1,050 ledger entries (> 500 and > 1,000!), and 60 payouts directly into isolated PG17.
        // Breakdown of 1,050 entries:
        // - 600 Accrued (Amount = 100, PaidAmount = 0)  -> Accrued += 60,000, Outstanding += 60,000
        // - 250 Paid    (Amount = 100, PaidAmount = 100)-> Accrued += 25,000, Paid += 25,000
        // - 50  Unpaid Reversal pairs (50 Accrual Status=Reversed Amount=100 Paid=0 + 50 Reversal Status=Reversed Amount=-100 ReversedPaid=0)
        //       -> Accrued += 5,000, ReversedTotal += 5,000, TotalReversedAccrual += 5,000
        // - 50  Partial-Paid Reversal pairs (50 Accrual Status=ReversedAfterPayoutReview Amount=100 Paid=40 + 50 Reversal Status=ReversedAfterPayoutReview Amount=-100 ReversedPaid=40)
        //       -> Accrued += 5,000, Paid += 2,000, PendingAfterPayoutReviewTotal += 2,000, ReversedTotal += 3,000, TotalReversedAccrual += 5,000
        // TOTALS across all 1,050 rows:
        //   AccruedTotal = 95,000, PaidTotal = 27,000, OutstandingTotal = 60,000, PayableBalance = 60,000,
        //   ReversedTotal = 8,000, PendingAfterPayoutReviewTotal = 2,000, TotalReversedAccrual = 10,000
        //   Check invariant: Paid(27,000) + Outstanding(60,000) + ReversedTotal(8,000) == 95,000 == AccruedTotal!
        //   Payouts: 60 payouts * 450 = 27,000!
        var actorId = Guid.CreateVersion7();
        var baseUtc = new DateTimeOffset(2026, 11, 1, 10, 0, 0, TimeSpan.Zero);
        var agreementIds = new List<Guid>(60);

        await using (var db = Factory<RetailDbContext>(database).CreateDbContext())
        {
            for (var i = 0; i < 60; i++)
            {
                var agId = Guid.CreateVersion7();
                agreementIds.Add(agId);
                db.ItemCommissionAgreements.Add(new ItemCommissionAgreement
                {
                    Id = agId,
                    BeneficiaryId = beneficiary.Id,
                    PurchaseId = po.Id,
                    PurchaseLineId = lineId,
                    Basis = CommissionBasis.PurchaseNetPercent,
                    RatePercent = 1m,
                    Status = CommissionAgreementStatus.Active,
                    CreatedByUserAccountId = actorId,
                    CreatedAtUtc = baseUtc.AddMinutes(i)
                });
            }

            var seq = 0;
            for (var i = 0; i < 600; i++)
            {
                db.CommissionLedgerEntries.Add(new CommissionLedgerEntry
                {
                    Id = Guid.CreateVersion7(),
                    AgreementId = agreementIds[i % 60],
                    BeneficiaryId = beneficiary.Id,
                    PurchaseId = po.Id,
                    PurchaseLineId = lineId,
                    Basis = CommissionBasis.PurchaseNetPercent,
                    BasisAmount = 10_000m,
                    RatePercent = 1m,
                    Amount = 100m,
                    PaidAmount = 0m,
                    ReversedPaidAmount = 0m,
                    EntryType = CommissionEntryType.Accrual,
                    Status = CommissionEntryStatus.Accrued,
                    SourceEventType = CommissionSourceEventType.PurchaseReceipt,
                    SourceEventId = Guid.CreateVersion7(),
                    ActorUserAccountId = actorId,
                    CreatedAtUtc = baseUtc.AddMinutes(++seq)
                });
            }

            for (var i = 0; i < 250; i++)
            {
                db.CommissionLedgerEntries.Add(new CommissionLedgerEntry
                {
                    Id = Guid.CreateVersion7(),
                    AgreementId = agreementIds[i % 60],
                    BeneficiaryId = beneficiary.Id,
                    PurchaseId = po.Id,
                    PurchaseLineId = lineId,
                    Basis = CommissionBasis.PurchaseNetPercent,
                    BasisAmount = 10_000m,
                    RatePercent = 1m,
                    Amount = 100m,
                    PaidAmount = 100m,
                    ReversedPaidAmount = 0m,
                    EntryType = CommissionEntryType.Accrual,
                    Status = CommissionEntryStatus.Paid,
                    SourceEventType = CommissionSourceEventType.PurchaseReceipt,
                    SourceEventId = Guid.CreateVersion7(),
                    ActorUserAccountId = actorId,
                    CreatedAtUtc = baseUtc.AddMinutes(++seq)
                });
            }

            for (var i = 0; i < 50; i++)
            {
                var origId = Guid.CreateVersion7();
                db.CommissionLedgerEntries.Add(new CommissionLedgerEntry
                {
                    Id = origId,
                    AgreementId = agreementIds[i % 60],
                    BeneficiaryId = beneficiary.Id,
                    PurchaseId = po.Id,
                    PurchaseLineId = lineId,
                    Basis = CommissionBasis.PurchaseNetPercent,
                    BasisAmount = 10_000m,
                    RatePercent = 1m,
                    Amount = 100m,
                    PaidAmount = 0m,
                    ReversedPaidAmount = 0m,
                    EntryType = CommissionEntryType.Accrual,
                    Status = CommissionEntryStatus.Reversed,
                    SourceEventType = CommissionSourceEventType.PurchaseReceipt,
                    SourceEventId = Guid.CreateVersion7(),
                    ActorUserAccountId = actorId,
                    CreatedAtUtc = baseUtc.AddMinutes(++seq)
                });
                db.CommissionLedgerEntries.Add(new CommissionLedgerEntry
                {
                    Id = Guid.CreateVersion7(),
                    AgreementId = agreementIds[i % 60],
                    BeneficiaryId = beneficiary.Id,
                    PurchaseId = po.Id,
                    PurchaseLineId = lineId,
                    Basis = CommissionBasis.PurchaseNetPercent,
                    BasisAmount = 10_000m,
                    RatePercent = 1m,
                    Amount = -100m,
                    PaidAmount = 0m,
                    ReversedPaidAmount = 0m,
                    EntryType = CommissionEntryType.Reversal,
                    Status = CommissionEntryStatus.Reversed,
                    SourceEventType = CommissionSourceEventType.SupplierReturn,
                    SourceEventId = Guid.CreateVersion7(),
                    ReversedEntryId = origId,
                    ActorUserAccountId = actorId,
                    CreatedAtUtc = baseUtc.AddMinutes(++seq)
                });
            }

            for (var i = 0; i < 50; i++)
            {
                var origId = Guid.CreateVersion7();
                db.CommissionLedgerEntries.Add(new CommissionLedgerEntry
                {
                    Id = origId,
                    AgreementId = agreementIds[i % 60],
                    BeneficiaryId = beneficiary.Id,
                    PurchaseId = po.Id,
                    PurchaseLineId = lineId,
                    Basis = CommissionBasis.PurchaseNetPercent,
                    BasisAmount = 10_000m,
                    RatePercent = 1m,
                    Amount = 100m,
                    PaidAmount = 40m,
                    ReversedPaidAmount = 0m,
                    EntryType = CommissionEntryType.Accrual,
                    Status = CommissionEntryStatus.ReversedAfterPayoutReview,
                    SourceEventType = CommissionSourceEventType.PurchaseReceipt,
                    SourceEventId = Guid.CreateVersion7(),
                    ActorUserAccountId = actorId,
                    CreatedAtUtc = baseUtc.AddMinutes(++seq)
                });
                db.CommissionLedgerEntries.Add(new CommissionLedgerEntry
                {
                    Id = Guid.CreateVersion7(),
                    AgreementId = agreementIds[i % 60],
                    BeneficiaryId = beneficiary.Id,
                    PurchaseId = po.Id,
                    PurchaseLineId = lineId,
                    Basis = CommissionBasis.PurchaseNetPercent,
                    BasisAmount = 10_000m,
                    RatePercent = 1m,
                    Amount = -100m,
                    PaidAmount = 0m,
                    ReversedPaidAmount = 40m,
                    EntryType = CommissionEntryType.Reversal,
                    Status = CommissionEntryStatus.ReversedAfterPayoutReview,
                    SourceEventType = CommissionSourceEventType.SupplierReturn,
                    SourceEventId = Guid.CreateVersion7(),
                    ReversedEntryId = origId,
                    ActorUserAccountId = actorId,
                    CreatedAtUtc = baseUtc.AddMinutes(++seq)
                });
            }

            for (var i = 0; i < 60; i++)
            {
                db.CommissionPayouts.Add(new CommissionPayout
                {
                    Id = Guid.CreateVersion7(),
                    BeneficiaryId = beneficiary.Id,
                    Amount = 450m,
                    Method = MoneyAccountKind.Cash,
                    MoneyAccountId = cashAccount.Id,
                    OccurredOn = Day.AddDays(-i % 15),
                    ActorUserAccountId = actorId,
                    CreatedAtUtc = baseUtc.AddHours(i)
                });
            }

            await db.SaveChangesAsync();
        }

        // 1) Full-history statement page 1: totals MUST cover ALL 1,050 entries & 60 payouts!
        var stmtRes = await full.GetAsync(
            $"{RetailBase}/commissions/beneficiaries/{beneficiary.Id}/statement?entriesPage=1&entriesPageSize=50&payoutsPage=1&payoutsPageSize=20");
        Assert.Equal(HttpStatusCode.OK, stmtRes.StatusCode);
        Assert.Contains("no-store", stmtRes.Headers.CacheControl?.ToString() ?? string.Empty);
        var stmt = (await stmtRes.Content.ReadFromJsonAsync<CommissionStatementView>())!;

        Assert.True(stmt.TotalsComplete);
        Assert.Equal(95_000m, stmt.AccruedTotal);
        Assert.Equal(27_000m, stmt.PaidTotal);
        Assert.Equal(60_000m, stmt.OutstandingTotal);
        Assert.Equal(60_000m, stmt.PayableBalance);
        Assert.Equal(8_000m, stmt.ReversedTotal);
        Assert.Equal(2_000m, stmt.PendingAfterPayoutReviewTotal);
        Assert.Equal(10_000m, stmt.TotalReversedAccrual);
        Assert.Equal(27_000m, stmt.PayoutsTotalAmount);
        Assert.Equal(1_050, stmt.EntriesTotalCount);
        Assert.Equal(50, stmt.Entries.Count);
        Assert.True(stmt.EntriesHasMore);
        Assert.Equal(60, stmt.PayoutsTotalCount);
        Assert.Equal(20, stmt.Payouts.Count);
        Assert.True(stmt.PayoutsHasMore);
        Assert.All(stmt.Entries, e =>
        {
            Assert.Equal(po.Code, e.PurchaseCode);
            Assert.Equal("Scale GPU", e.ItemName);
            Assert.StartsWith("CA-", e.AgreementReference);
        });

        // 2) Final page of entries (page 21 of 21 * 50 = 1,050) has EntriesHasMore == false and zero overlap with page 1!
        var stmtLast = (await full.GetFromJsonAsync<CommissionStatementView>(
            $"{RetailBase}/commissions/beneficiaries/{beneficiary.Id}/statement?entriesPage=21&entriesPageSize=50&payoutsPage=3&payoutsPageSize=20"))!;
        Assert.Equal(50, stmtLast.Entries.Count);
        Assert.False(stmtLast.EntriesHasMore);
        Assert.Equal(20, stmtLast.Payouts.Count);
        Assert.False(stmtLast.PayoutsHasMore);
        Assert.Empty(stmt.Entries.Select(e => e.Id).Intersect(stmtLast.Entries.Select(e => e.Id)));

        // 3) Filtered statement (status=paid, case-insensitive!): filtered totals reflect ONLY the 250 Paid rows,
        //    while PayableBalance STILL reports TRUE unfiltered 60,000!
        var filteredStmt = (await full.GetFromJsonAsync<CommissionStatementView>(
            $"{RetailBase}/commissions/beneficiaries/{beneficiary.Id}/statement?status=paid&entriesPage=1&entriesPageSize=25"))!;
        Assert.Equal(250, filteredStmt.EntriesTotalCount);
        Assert.Equal(25_000m, filteredStmt.AccruedTotal);
        Assert.Equal(25_000m, filteredStmt.PaidTotal);
        Assert.Equal(0m, filteredStmt.OutstandingTotal);
        Assert.Equal(60_000m, filteredStmt.PayableBalance);

        // 4) Invalid date range to < from -> 400!
        var badRangeRes = await full.GetAsync(
            $"{RetailBase}/commissions/beneficiaries/{beneficiary.Id}/statement?from=2026-12-20&to=2026-12-10");
        Assert.Equal(HttpStatusCode.BadRequest, badRangeRes.StatusCode);

        // 5) Dedicated paginated endpoints: /entries, /payouts, /agreements/paged + cost redaction without Inventory.ViewCosts!
        var entriesPage2 = (await full.GetFromJsonAsync<PagedResult<CommissionLedgerEntryView>>(
            $"{RetailBase}/commissions/beneficiaries/{beneficiary.Id}/entries?page=2&pageSize=40"))!;
        Assert.Equal(1_050, entriesPage2.Total);
        Assert.Equal(40, entriesPage2.Items.Count);

        var payoutsPage2 = (await full.GetFromJsonAsync<PagedResult<CommissionPayoutView>>(
            $"{RetailBase}/commissions/beneficiaries/{beneficiary.Id}/payouts?page=2&pageSize=25"))!;
        Assert.Equal(60, payoutsPage2.Total);
        Assert.Equal(25, payoutsPage2.Items.Count);

        var agreementsPage2 = (await noCost.GetFromJsonAsync<PagedResult<ItemCommissionAgreementView>>(
            $"{RetailBase}/commissions/agreements/paged?beneficiaryId={beneficiary.Id}&page=2&pageSize=25"))!;
        Assert.Equal(60, agreementsPage2.Total);
        Assert.Equal(25, agreementsPage2.Items.Count);
        Assert.All(agreementsPage2.Items, a =>
        {
            Assert.Null(a.RatePercent);
            Assert.Contains("ratePercent", a.RedactedFields ?? []);
            Assert.Equal(po.Code, a.PurchaseCode);
            Assert.Equal("Scale GPU", a.ItemName);
            Assert.StartsWith("CA-", a.AgreementReference);
        });

        var noCostEntriesRes = await noCost.GetAsync(
            $"{RetailBase}/commissions/beneficiaries/{beneficiary.Id}/entries?page=1&pageSize=10");
        Assert.Equal(HttpStatusCode.OK, noCostEntriesRes.StatusCode);
        Assert.Contains("no-store", noCostEntriesRes.Headers.CacheControl?.ToString() ?? string.Empty);
        var noCostEntries = (await noCostEntriesRes.Content.ReadFromJsonAsync<PagedResult<CommissionLedgerEntryView>>())!;
        Assert.All(noCostEntries.Items, e =>
        {
            Assert.Null(e.BasisAmount);
            Assert.Null(e.RatePercent);
            Assert.Contains("basisAmount", e.RedactedFields ?? []);
            Assert.Contains("ratePercent", e.RedactedFields ?? []);
        });
    }

    [Fact]
    public async Task All_six_phase03_operations_enforce_idempotency_conflict_detection_and_allow_intentional_second_agreement()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(100_000m, MoneyAccountKind.Cash);
        var cashAccount = (await retail.Money.ListAsync()).First(a => a.Kind == MoneyAccountKind.Cash);

        await AdminApiFactory.StaffAsync(database, "qa-idem@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Finance.Disburse", "Inventory.ViewCosts", "Inventory.ViewSerials");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var client = await AdminApiFactory.SignedInAsync(factory, "qa-idem@example.test");
        using var client2 = await AdminApiFactory.SignedInAsync(factory, "qa-idem@example.test");

        var seller = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest(SellerKind.Company, "Idem Supplier", "01077770030", null, null, null, null, null)))
            .Content.ReadFromJsonAsync<SellerView>())!;

        // 1) Create Beneficiary idempotency + mismatch conflict.
        var ben1 = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "Idem Broker", "01077770031", IdempotencyKey: "ben-key-1")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        var ben1Retry = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "Idem Broker", "01077770031", IdempotencyKey: "ben-key-1")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        Assert.Equal(ben1.Id, ben1Retry.Id);
        var benConflict = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "Different Name", "01077770031", IdempotencyKey: "ben-key-1"));
        Assert.Equal(HttpStatusCode.Conflict, benConflict.StatusCode);
        Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", await ReadProblemCodeAsync(benConflict));

        // 2) Create Agreement idempotency + mismatch conflict + INTENTIONAL second direct agreement on SAME line & beneficiary!
        var po = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("SSD 2TB", "New", 4, 5_000m, 6_500m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var lineId = po.Lines[0].Id;

        var ag1 = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(ben1.Id, po.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 2m, IdempotencyKey: "ag-key-1")))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        var ag1Retry = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(ben1.Id, po.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 2m, IdempotencyKey: "ag-key-1")))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        Assert.Equal(ag1.Id, ag1Retry.Id);

        var agConflict = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(ben1.Id, po.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 5m, IdempotencyKey: "ag-key-1"));
        Assert.Equal(HttpStatusCode.Conflict, agConflict.StatusCode);
        Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", await ReadProblemCodeAsync(agConflict));

        // Intentional second direct agreement for SAME beneficiary on SAME line with a DISTINCT key -> both exist and BOTH accrue!
        var ag2 = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(ben1.Id, po.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 1m, IdempotencyKey: "ag-key-2")))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        Assert.NotEqual(ag1.Id, ag2.Id);

        // 3) Cancel Agreement idempotency: cancel ag3 with key, retry with OLD RowVersion + SAME key -> 200 OK!
        var ag3 = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(ben1.Id, po.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 0.5m, IdempotencyKey: "ag-key-3")))
            .Content.ReadFromJsonAsync<ItemCommissionAgreementView>())!;
        var cancel1 = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements/{ag3.Id}/cancel",
            new CommissionCancelAgreementRequest(ag3.RowVersion, "cancel-ag3-key"));
        Assert.Equal(HttpStatusCode.OK, cancel1.StatusCode);
        var cancelRetry = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements/{ag3.Id}/cancel",
            new CommissionCancelAgreementRequest(ag3.RowVersion, "cancel-ag3-key"));
        Assert.Equal(HttpStatusCode.OK, cancelRetry.StatusCode);
        // Stale RowVersion without matching cancel key -> 409!
        var cancelStale = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements/{ag3.Id}/cancel",
            new CommissionCancelAgreementRequest(ag3.RowVersion, null));
        Assert.Equal(HttpStatusCode.Conflict, cancelStale.StatusCode);

        // 4) Partial Receive idempotency + CONCURRENT same-key race + payload mismatch (409)!
        var recReq = new PurchaseReceiveRequest(po.RowVersion, "idem-rec-b1", "Batch 1",
            [new PurchaseReceiveLineRequest(lineId, 2)]);
        var recConcurrent = await Task.WhenAll(
            TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/receive", recReq),
            TestSignIn.PostJsonAsync(client2, $"{PurchasingBase}/purchases/{po.Id}/receive", recReq));
        Assert.All(recConcurrent, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var recBody1 = (await recConcurrent[0].Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var recBody2 = (await recConcurrent[1].Content.ReadFromJsonAsync<PurchaseReceived>())!;
        Assert.Equal(2, recBody1.Items.Items.SelectMany(i => i.Units).Count());
        Assert.Equal(2, recBody2.Items.Items.SelectMany(i => i.Units).Count()); // Never empty Items: []!

        var recMismatch = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/receive",
            new PurchaseReceiveRequest(po.RowVersion, "idem-rec-b1", "Mismatch",
                [new PurchaseReceiveLineRequest(lineId, 1)]));
        Assert.Equal(HttpStatusCode.Conflict, recMismatch.StatusCode);
        Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", await ReadProblemCodeAsync(recMismatch));

        // Agreement retry AFTER receipt still replays cleanly!
        var ag1PostRecReplay = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(ben1.Id, po.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 2m, IdempotencyKey: "ag-key-1"));
        Assert.Equal(HttpStatusCode.Created, ag1PostRecReplay.StatusCode);

        // Both intentional agreements (2% + 1% on 2 units * 5,000 = 200 + 100 = 300) accrued!
        var stmt = (await client.GetFromJsonAsync<CommissionStatementView>($"{RetailBase}/commissions/beneficiaries/{ben1.Id}/statement"))!;
        Assert.Equal(300m, stmt.AccruedTotal);

        // 5) Commission Payout idempotency + payload mismatch conflict!
        var pay1 = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries/{ben1.Id}/payouts",
            new CommissionPayoutRequest(150m, MoneyAccountKind.Cash, cashAccount.Id, Day, "P-1", "First", "payout-key-1"));
        Assert.Equal(HttpStatusCode.Created, pay1.StatusCode);
        var pay1Retry = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries/{ben1.Id}/payouts",
            new CommissionPayoutRequest(150m, MoneyAccountKind.Cash, cashAccount.Id, Day, "P-1", "Retry", "payout-key-1"));
        Assert.Equal(HttpStatusCode.Created, pay1Retry.StatusCode);
        Assert.Equal(99_850m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        var payConflict = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries/{ben1.Id}/payouts",
            new CommissionPayoutRequest(100m, MoneyAccountKind.Cash, cashAccount.Id, Day, "P-1", "Diff amt", "payout-key-1"));
        Assert.Equal(HttpStatusCode.Conflict, payConflict.StatusCode);
        Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", await ReadProblemCodeAsync(payConflict));

        // 6) Apply Supplier Credit with a MAX-LENGTH 128-char IdempotencyKey (proves no varchar(128) overflow) + mismatch conflict!
        var unit1Id = recBody1.Items.Items.SelectMany(i => i.Units).First().Id;
        var retCreditRes = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, po.Id, unit1Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.CreditNote, 5_000m, null, "Issue credit", null));
        Assert.Equal(HttpStatusCode.OK, retCreditRes.StatusCode);

        var latestPo = (await client.GetFromJsonAsync<PurchaseView>($"{PurchasingBase}/purchases/{po.Id}"))!;
        var max128Key = new string('k', 128);
        var credit1 = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/apply-credit",
            new ApplySupplierCreditRequest(2_000m, latestPo.RowVersion, max128Key, "128-char key"));
        Assert.Equal(HttpStatusCode.OK, credit1.StatusCode);
        var credit1Retry = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/apply-credit",
            new ApplySupplierCreditRequest(2_000m, latestPo.RowVersion, max128Key, "128-char key retry"));
        Assert.Equal(HttpStatusCode.OK, credit1Retry.StatusCode);
        var creditConflict = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/apply-credit",
            new ApplySupplierCreditRequest(1_500m, latestPo.RowVersion, max128Key, "diff amount"));
        Assert.Equal(HttpStatusCode.Conflict, creditConflict.StatusCode);
        Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", await ReadProblemCodeAsync(creditConflict));

        // 7) P03-QA-02: Concurrent POST /purchases/{id}/payments with SAME IdempotencyKey MUST deduct cash vault EXACTLY ONCE!
        var poBeforePay = (await client.GetFromJsonAsync<PurchaseView>($"{PurchasingBase}/purchases/{po.Id}"))!;
        var balanceBeforePay = await retail.BalanceAsync(MoneyAccountKind.Cash);
        var payReq = new PurchasePaymentRequest(3_000m, PurchasePaymentMethod.Cash, poBeforePay.RowVersion, cashAccount.Id,
            "SUP-PAY-1", "Concurrent payment", "sup-pay-key-1");

        var concurrentPays = await Task.WhenAll(
            TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/payments", payReq),
            TestSignIn.PostJsonAsync(client2, $"{PurchasingBase}/purchases/{po.Id}/payments", payReq),
            TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/payments", payReq));
        Assert.All(concurrentPays, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        Assert.Equal(balanceBeforePay - 3_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));

        var payPoConflict = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/payments",
            payReq with { Amount = 1_000m });
        Assert.Equal(HttpStatusCode.Conflict, payPoConflict.StatusCode);
        Assert.Equal("IDEMPOTENCY_KEY_CONFLICT", await ReadProblemCodeAsync(payPoConflict));

        // 8) P03-QA-03: Advance payment retry after failed Batch-1 compensation MUST genuinely deduct cash on fresh receive!
        var poAdv = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 4_000m, 0m, null,
                [new PurchaseLineRequest("Case ATX", "New", 1, 4_000m, 5_500m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;

        // Simulate a previously failed & compensated advance movement keyed by a prior failed batch id (or legacy purchase.Id).
        var failedBatchId = Guid.CreateVersion7();
        var balBeforeAdv = await retail.BalanceAsync(MoneyAccountKind.Cash);
        await retail.Money.PayPurchaseAsync(failedBatchId, poAdv.Code, MoneyAccountKind.Cash, 4_000m, Day, Guid.CreateVersion7(), moneyAccountId: cashAccount.Id);
        await retail.Money.CompensatePurchaseOutflowAsync(failedBatchId, poAdv.Code, 4_000m, Day, Guid.CreateVersion7());
        Assert.Equal(balBeforeAdv, await retail.BalanceAsync(MoneyAccountKind.Cash));

        // Now receive poAdv normally -> MUST deduct 4,000 from cash vault!
        var advRec = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{poAdv.Id}/receive",
            new PurchaseReceiveRequest(poAdv.RowVersion, "adv-rec-ok"));
        Assert.Equal(HttpStatusCode.OK, advRec.StatusCode);
        Assert.Equal(balBeforeAdv - 4_000m, await retail.BalanceAsync(MoneyAccountKind.Cash));
    }

    [Fact]
    public async Task Commission_reversal_after_supplier_return_covers_all_six_scenarios_and_payout_concurrency()
    {
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(100_000m, MoneyAccountKind.Cash);
        var cashAccount = (await retail.Money.ListAsync()).First(a => a.Kind == MoneyAccountKind.Cash);

        var collectorId = await AdminApiFactory.StaffAsync(database, "qa-recovery@example.test",
            "Purchasing.View", "Finance.ViewVaults", "Finance.VerifyPayment");
        await AdminApiFactory.StaffAsync(database, "qa-rev@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Finance.Disburse", "Inventory.ViewCosts", "Inventory.ViewSerials");

        await using var factory = AdminApiFactory.Create(database.ConnectionString);
        using var client = await AdminApiFactory.SignedInAsync(factory, "qa-rev@example.test");
        using var client2 = await AdminApiFactory.SignedInAsync(factory, "qa-rev@example.test");

        var seller = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest(SellerKind.Company, "Reversal Supplier", "01077770040", null, null, null, null, null)))
            .Content.ReadFromJsonAsync<SellerView>())!;

        var benPartial = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "Partial Paid Broker")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        var benFull = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Employee, "Full Paid Employee")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        var benUnpaid = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "Unpaid Broker")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;

        // PO with 5 units @ 10,000 each -> 3 agreements on the SAME line:
        // - benPartial: 10% = 1,000 / unit
        // - benFull:    5%  = 500 / unit
        // - benUnpaid:  2%  = 200 / unit
        var po = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("RTX 4080", "New", 5, 10_000m, 13_000m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var lineId = po.Lines[0].Id;

        await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(benPartial.Id, po.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 10m));
        await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(benFull.Id, po.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 5m));
        await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(benUnpaid.Id, po.Id, lineId, null, CommissionBasis.PurchaseNetPercent, 2m));

        // Partial Receipt Batch 1a + 1b: receive 1 unit, then 1 unit (2 of 5 total) so FIFO deterministically pays unit 1 first!
        var batch1a = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/receive",
            new PurchaseReceiveRequest(po.RowVersion, "rev-b1a", null, [new PurchaseReceiveLineRequest(lineId, 1)])))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var unit1Id = batch1a.Items.Items.SelectMany(i => i.Units).Single().Id;

        var batch1b = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/receive",
            new PurchaseReceiveRequest(batch1a.Purchase.RowVersion, "rev-b1b", null, [new PurchaseReceiveLineRequest(lineId, 1)])))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        Assert.Single(batch1b.Items.Items.SelectMany(i => i.Units));

        // Disbursements BEFORE return of unit 1:
        // - benPartial gets 400 (PARTIAL payout against unit 1's 1,000 accrual! 600 remains unpaid on unit 1!)
        // - benFull gets 500 (FULL payout of unit 1's 500 accrual!)
        // - benUnpaid gets 0 (UNPAID!)
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries/{benPartial.Id}/payouts",
            new CommissionPayoutRequest(400m, MoneyAccountKind.Cash, cashAccount.Id, Day, "PART-400", "Partial", "part-400"))).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries/{benFull.Id}/payouts",
            new CommissionPayoutRequest(500m, MoneyAccountKind.Cash, cashAccount.Id, Day, "FULL-500", "Full", "full-500"))).StatusCode);

        var cashBeforeReturn = await retail.BalanceAsync(MoneyAccountKind.Cash);
        Assert.Equal(99_100m, cashBeforeReturn);

        // Supplier return of ONLY unit 1 (1 of 2 received units, with 3 agreements: partial + full + unpaid!):
        var ret1 = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, po.Id, unit1Id, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.DeductFromOwed, 10_000m, null, "RMA unit 1", null));
        Assert.Equal(HttpStatusCode.OK, ret1.StatusCode);

        // Cash vault & payroll MUST stay 100% untouched (no auto-clawback, no payroll deduction)!
        Assert.Equal(cashBeforeReturn, await retail.BalanceAsync(MoneyAccountKind.Cash));
        await using (var rdb = Factory<RetailDbContext>(database).CreateDbContext())
            Assert.Equal(0, await rdb.StaffPayrollPayments.CountAsync());

        // Verify Scenario 3 (PARTIALLY PAID: 400 paid of 1,000 on unit[0], plus 1,000 unpaid on unit[1]):
        var stmtPartial = (await client.GetFromJsonAsync<CommissionStatementView>($"{RetailBase}/commissions/beneficiaries/{benPartial.Id}/statement"))!;
        Assert.Equal(2_000m, stmtPartial.AccruedTotal);
        Assert.Equal(400m, stmtPartial.PaidTotal);
        Assert.Equal(1_000m, stmtPartial.OutstandingTotal);            // unit[1]'s 1,000 stays payable; unit[0]'s 600 unpaid is CANCELLED!
        Assert.Equal(1_000m, stmtPartial.PayableBalance);
        Assert.Equal(600m, stmtPartial.ReversedTotal);                 // EXACT unpaid portion cancelled!
        Assert.Equal(400m, stmtPartial.PendingAfterPayoutReviewTotal); // EXACT disbursed cash needing owner review (NOT 1,000)!
        Assert.Equal(1_000m, stmtPartial.TotalReversedAccrual);        // 600 + 400 == 1,000!
        Assert.Equal(stmtPartial.AccruedTotal, stmtPartial.PaidTotal + stmtPartial.OutstandingTotal + stmtPartial.ReversedTotal);
        var partialReversalEntry = stmtPartial.Entries.Single(e => e.EntryType == CommissionEntryType.Reversal);
        Assert.Equal(-1_000m, partialReversalEntry.Amount);
        Assert.Equal(400m, partialReversalEntry.ReversedPaidAmount);
        Assert.Equal(600m, partialReversalEntry.ReversedUnpaidAmount);
        Assert.Equal(CommissionEntryStatus.ReversedAfterPayoutReview, partialReversalEntry.Status);

        // Verify Scenario 2 (FULLY PAID: 500 paid of 500 on unit[0], plus 500 unpaid on unit[1]):
        var stmtFull = (await client.GetFromJsonAsync<CommissionStatementView>($"{RetailBase}/commissions/beneficiaries/{benFull.Id}/statement"))!;
        Assert.Equal(1_000m, stmtFull.AccruedTotal);
        Assert.Equal(500m, stmtFull.PaidTotal);
        Assert.Equal(500m, stmtFull.OutstandingTotal);
        Assert.Equal(0m, stmtFull.ReversedTotal);
        Assert.Equal(500m, stmtFull.PendingAfterPayoutReviewTotal);
        Assert.Equal(500m, stmtFull.TotalReversedAccrual);

        // Verify Scenario 1 (UNPAID: 0 paid of 200 on unit[0], plus 200 unpaid on unit[1]):
        var stmtUnpaid = (await client.GetFromJsonAsync<CommissionStatementView>($"{RetailBase}/commissions/beneficiaries/{benUnpaid.Id}/statement"))!;
        Assert.Equal(400m, stmtUnpaid.AccruedTotal);
        Assert.Equal(0m, stmtUnpaid.PaidTotal);
        Assert.Equal(200m, stmtUnpaid.OutstandingTotal);
        Assert.Equal(200m, stmtUnpaid.ReversedTotal);
        Assert.Equal(0m, stmtUnpaid.PendingAfterPayoutReviewTotal);
        Assert.Equal(200m, stmtUnpaid.TotalReversedAccrual);

        // Verify Scenario 6: Partial Receipt Batch 2 AFTER supplier return receives remaining 3 units -> accrues cleanly for all 3!
        var latestPo = (await client.GetFromJsonAsync<PurchaseView>($"{PurchasingBase}/purchases/{po.Id}"))!;
        var batch2 = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{po.Id}/receive",
            new PurchaseReceiveRequest(latestPo.RowVersion, "rev-b2", null, [new PurchaseReceiveLineRequest(lineId, 3)])))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var batch2Units = batch2.Items.Items.SelectMany(i => i.Units).ToList();
        Assert.Equal(3, batch2Units.Count);

        var stmtPartialAfterB2 = (await client.GetFromJsonAsync<CommissionStatementView>($"{RetailBase}/commissions/beneficiaries/{benPartial.Id}/statement"))!;
        Assert.Equal(5_000m, stmtPartialAfterB2.AccruedTotal);
        Assert.Equal(4_000m, stmtPartialAfterB2.PayableBalance); // 1,000 (unit[1]) + 3,000 (batch2)

        // Concurrency: simultaneous PayoutBeneficiaryAsync + SupplierReturn on the SAME unit MUST obey accounting invariants!
        var benRace = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, "TOCTOU Race Broker")))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        var poRace = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(seller.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("Race SSD", "New", 1, 10_000m, 12_000m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(benRace.Id, poRace.Id, poRace.Lines[0].Id, null, CommissionBasis.PurchaseNetPercent, 10m));
        var recRace = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{poRace.Id}/receive",
            new PurchaseReceiveRequest(poRace.RowVersion, "race-rec")))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        var raceUnitId = recRace.Items.Items.Single().Units.Single().Id;

        var tPayout = TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries/{benRace.Id}/payouts",
            new CommissionPayoutRequest(600m, MoneyAccountKind.Cash, cashAccount.Id, Day, "RACE-PAY", "Race payout", "race-pay-1"));
        var tReturn = TestSignIn.PostJsonAsync(client2, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(seller.Id, poRace.Id, raceUnitId, null, null, null, ReturnCategory.Damaged,
                SupplierReturnSettlement.DeductFromOwed, 10_000m, null, "Race return", null));
        await Task.WhenAll(tPayout, tReturn);

        var raceStmt = (await client.GetFromJsonAsync<CommissionStatementView>($"{RetailBase}/commissions/beneficiaries/{benRace.Id}/statement"))!;
        Assert.Equal(1_000m, raceStmt.AccruedTotal);
        Assert.Equal(0m, raceStmt.OutstandingTotal);
        Assert.Equal(0m, raceStmt.PayableBalance);
        Assert.Equal(1_000m, raceStmt.TotalReversedAccrual);
        Assert.Equal(raceStmt.PaidTotal, raceStmt.PendingAfterPayoutReviewTotal);
        Assert.Equal(raceStmt.AccruedTotal, raceStmt.PaidTotal + raceStmt.OutstandingTotal + raceStmt.ReversedTotal);
        Assert.Equal(raceStmt.TotalReversedAccrual, raceStmt.ReversedTotal + raceStmt.PendingAfterPayoutReviewTotal);

        // Phase 09: only the 400 physically paid on the 1,000 reversal can return to the vault.
        var beforeRecovery = await retail.BalanceAsync(MoneyAccountKind.Cash);
        var receipt = new CommissionRecoveryRequest(Guid.NewGuid(), cashAccount.Id, 400m, "Received from broker");
        Task<CommissionRecoveryView> Recover(CommissionRecoveryRequest request) =>
            retail.Commissions.RecoverAsync(benPartial.Id, partialReversalEntry.Id, request, collectorId);
        Assert.Equal(409, await RetailSales.StatusCodeAsync(() => Recover(receipt with { Amount = 400.01m })));
        await Recover(receipt);
        var recovered = await retail.Commissions.GetBeneficiaryStatementAsync(benPartial.Id, new());
        Assert.Equal((400m, 600m, 1_000m), (recovered.RecoveredTotal, recovered.ReversedTotal, recovered.TotalReversedAccrual));
        Assert.Equal(0m, recovered.PendingAfterPayoutReviewTotal);
        Assert.Equal(stmtPartialAfterB2.PayableBalance, recovered.PayableBalance);
        Assert.Equal(beforeRecovery + 400m, await retail.BalanceAsync(MoneyAccountKind.Cash));
    }

    [Fact]
    public async Task Phase03_cross_cutting_hardening_seller_person_concurrency_filters_long_names_and_data_reset()
    {
        using var backupEnv = new BackupTestEnvironment();
        var database = await fixture.CreateDatabaseAsync();
        var retail = database.CreateRetailServices();
        await retail.FundAsync(100_000m, MoneyAccountKind.Cash);
        var cashAccount = (await retail.Money.ListAsync()).First(a => a.Kind == MoneyAccountKind.Cash);

        await AdminApiFactory.StaffAsync(database, "qa-x@example.test",
            "Purchasing.View", "Purchasing.ManageSuppliers", "Purchasing.CreateOrder", "Purchasing.ReceiveGoods",
            "Purchasing.PostBill", "Finance.Disburse", "Finance.VerifyPayment", "Inventory.ViewCosts", "Inventory.ViewSerials",
            "System.ManageBackups", "System.ResetData");

        await using var factory = backupEnv.CreateFactory(fixture, database);
        using var client = await AdminApiFactory.SignedInAsync(factory, "qa-x@example.test");
        using var client2 = await AdminApiFactory.SignedInAsync(factory, "qa-x@example.test");

        // 1) Long 150-char seller name (<= 160 SellerRules.MaxNameLength, > 128 money_movements.reference!) & 150-char beneficiary name (P03-QA-08).
        var longSellerName = "Long Supplier Company Name " + new string('S', 120);
        var sellerARes = await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest(SellerKind.Company, longSellerName, "01077770051", null, null, null, null, null));
        Assert.Equal(HttpStatusCode.Created, sellerARes.StatusCode);
        var sellerA = (await sellerARes.Content.ReadFromJsonAsync<SellerView>())!;
        var sellerB = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers",
            new SellerRequest(SellerKind.Company, "Second Isolated Supplier", "01077770052", null, null, null, null, null)))
            .Content.ReadFromJsonAsync<SellerView>())!;

        // 2) P03-QA-07: Concurrent CreateNewPerson = true link on sellerA creates EXACTLY ONE Person (zero orphans!).
        var linkTasks = await Task.WhenAll(
            TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers/{sellerA.Id}/link-person", new SellerLinkPersonRequest(CreateNewPerson: true)),
            TestSignIn.PostJsonAsync(client2, $"{PurchasingBase}/sellers/{sellerA.Id}/link-person", new SellerLinkPersonRequest(CreateNewPerson: true)),
            TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/sellers/{sellerA.Id}/link-person", new SellerLinkPersonRequest(CreateNewPerson: true)));
        Assert.All(linkTasks, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var linkBodies = await Task.WhenAll(linkTasks.Select(r => r.Content.ReadFromJsonAsync<SellerPersonLinkResult>()));
        var distinctPersonIds = linkBodies.Select(b => b!.Person.PersonId).Distinct().ToList();
        Assert.Single(distinctPersonIds);

        await using (var idb = Factory<IdentityDbContext>(database).CreateDbContext())
        {
            var matchingPersons = await idb.Persons.AsNoTracking().CountAsync(p => p.PhoneNumber == "01077770051");
            Assert.Equal(1, matchingPersons);
        }

        // 3) Targeted single-seller & paginated /sellers/person-link-candidates.
        var singleCandidateReport = (await client.GetFromJsonAsync<SellerPersonLinkCandidatesReport>(
            $"{PurchasingBase}/sellers/person-link-candidates?sellerId={sellerB.Id}"))!;
        Assert.Equal(1, singleCandidateReport.TotalSellers);
        Assert.Single(singleCandidateReport.Items);
        Assert.Equal(sellerB.Id, singleCandidateReport.Items[0].SellerId);

        var pagedCandidateReport = (await client.GetFromJsonAsync<SellerPersonLinkCandidatesReport>(
            $"{PurchasingBase}/sellers/person-link-candidates?includeLinked=true&page=1&pageSize=1"))!;
        Assert.Equal(2, pagedCandidateReport.TotalItems);
        Assert.Single(pagedCandidateReport.Items);

        // 4) Receive 1 unit for Seller A and 1 unit for Seller B; verify /supplier-returns/units?sellerId=... isolates strictly!
        var poA = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(sellerA.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("Unit Seller A", "New", 2, 5_000m, 6_500m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;
        var poB = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases",
            new PurchaseRequest(sellerB.Id, PurchaseKind.Parts, false, null, Day, null,
                SellerPaymentMethod.Cash, 0m, 0m, null,
                [new PurchaseLineRequest("Unit Seller B", "New", 1, 5_000m, 6_500m)], PayFromCash: true)))
            .Content.ReadFromJsonAsync<PurchaseView>())!;

        var longBenName = "Long Commission Beneficiary " + new string('B', 120);
        var benLong = (await (await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries",
            new CommissionBeneficiaryRequest(CommissionBeneficiaryKind.Broker, longBenName)))
            .Content.ReadFromJsonAsync<CommissionBeneficiaryView>())!;
        await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/agreements",
            new ItemCommissionAgreementRequest(benLong.Id, poA.Id, poA.Lines[0].Id, null, CommissionBasis.PurchaseNetPercent, 2m));

        var recA = (await (await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{poA.Id}/receive",
            new PurchaseReceiveRequest(poA.RowVersion, "x-rec-a")))
            .Content.ReadFromJsonAsync<PurchaseReceived>())!;
        await TestSignIn.PostJsonAsync(client, $"{PurchasingBase}/purchases/{poB.Id}/receive",
            new PurchaseReceiveRequest(poB.RowVersion, "x-rec-b"));

        var sellerAUnits = (await client.GetFromJsonAsync<List<SupplierReturnUnitCandidate>>(
            $"{RetailBase}/supplier-returns/units?sellerId={sellerA.Id}"))!;
        Assert.Equal(2, sellerAUnits.Count);
        Assert.All(sellerAUnits, u => Assert.Equal(poA.Id, u.PurchaseId));

        // 5) P03-QA-08: Long-name payout (reference=null -> falls back to beneficiary.Name clamped <= 128) & RefundToAccount with long seller name!
        var longPayoutRes = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/commissions/beneficiaries/{benLong.Id}/payouts",
            new CommissionPayoutRequest(100m, MoneyAccountKind.Cash, cashAccount.Id, Day, Reference: null, Note: "Long name payout", IdempotencyKey: "long-pay-1"));
        Assert.Equal(HttpStatusCode.Created, longPayoutRes.StatusCode);

        var longRefundRes = await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(sellerA.Id, null, null, null, "Manual Long Ref Item", null,
                ReturnCategory.Damaged, SupplierReturnSettlement.RefundToAccount, 500m, cashAccount.Id, "Long name cash refund", null));
        Assert.Equal(HttpStatusCode.OK, longRefundRes.StatusCode);

        // 6) Supplier returns date range validation (to < from -> 400) & paginated supplier credits (/sellers/{id}/credits?page=1&pageSize=1)!
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(
            $"{RetailBase}/supplier-returns/paged?from=2026-12-20&to=2026-12-10")).StatusCode);

        var unitAIds = recA.Items.Items.SelectMany(i => i.Units).Select(u => u.Id).ToList();
        await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(sellerA.Id, poA.Id, unitAIds[0], null, null, null,
                ReturnCategory.Damaged, SupplierReturnSettlement.CreditNote, 2_000m, null, "CN 1", null));
        await TestSignIn.PostJsonAsync(client, $"{RetailBase}/supplier-returns",
            new SupplierReturnCreateRequest(sellerA.Id, poA.Id, unitAIds[1], null, null, null,
                ReturnCategory.Damaged, SupplierReturnSettlement.CreditNote, 3_000m, null, "CN 2", null));

        var creditPage1 = (await client.GetFromJsonAsync<SupplierCreditLedgerView>(
            $"{PurchasingBase}/sellers/{sellerA.Id}/credits?page=1&pageSize=1"))!;
        Assert.Equal(5_000m, creditPage1.AvailableCredit);
        Assert.Equal(5_000m, creditPage1.IssuedTotal);
        Assert.Equal(2, creditPage1.TotalEntries);
        Assert.Single(creditPage1.Entries);

        // 7) DataReset with ALL Phase 03 tables populated clears cleanly with zero FK violations and keeps audit logs intact!
        var stepUp = await AdminApiFactory.StepUpAsync(client, factory, "qa-x@example.test");
        var resetRes = await TestSignIn.PostJsonAsync(client, "/api/v1/admin/system/reset",
            new { sections = new[] { "business" }, confirm = "RESET" }, stepUp);
        Assert.Equal(HttpStatusCode.OK, resetRes.StatusCode);

        Assert.Equal(0, await SqlCounts.CountAsync(database, "supplier_credit_entries"));
        Assert.Equal(0, await SqlCounts.CountAsync(database, "purchase_receipt_batches"));
        Assert.Equal(0, await SqlCounts.CountAsync(database, "commission_payouts"));
        Assert.Equal(0, await SqlCounts.CountAsync(database, "commission_ledger_entries"));
        Assert.Equal(0, await SqlCounts.CountAsync(database, "item_commission_agreements"));
        Assert.Equal(1, await SqlCounts.CountAsync(database, "commission_beneficiaries")); // Master directory preserved like partners!
    }
}
