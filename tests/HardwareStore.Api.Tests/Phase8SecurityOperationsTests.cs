using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using HardwareStore.Modules.Auditing;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;
using static HardwareStore.Api.Tests.RetailSales;

namespace HardwareStore.Api.Tests;

/// <summary>
/// Phase 8 — Data safety, authorization boundaries, append-only audit/revision preservation,
/// FK-safe DataReset with partner-paid expenses + payroll templates, and independent RestoreDrill verification
/// on PostgreSQL 17.
/// </summary>
[Trait("Category", "RequiresDocker")]
public sealed class Phase8SecurityOperationsTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string OwnerEmail = "p8-owner@example.test";
    private const string TesterEmail = "p8-tester@example.test";
    private const string CashierEmail = "p8-cashier@example.test";
    private const string CustomerEmail = "p8-customer@example.test";

    private sealed record ResetResult(string[] Sections, Guid BackupRunId, int RowsDeleted);

    [Fact]
    public async Task DataReset_succeeds_with_partner_paid_expense_and_payroll_template_and_before_reset_backup_passes_restore_drill()
    {
        using var environment = new BackupTestEnvironment();
        var database = await fixture.CreateDatabaseAsync();
        var ownerId = await AdminApiFactory.StaffAsync(database, OwnerEmail,
            "System.ManageBackups", "System.ResetData", "System.StoreSettings");
        await using var factory = environment.CreateFactory(fixture, database);
        using var owner = await AdminApiFactory.SignedInAsync(factory, OwnerEmail);

        // Seed financed sale -> partner earning -> partner-paid expense (creates FK partner_settlements.expense_id -> retail_expenses.id!)
        // PLUS a StaffSalary with AutoPostMonthly=true (links staff_salaries.recurring_expense_id -> recurring_expenses.id!)
        var retail = database.CreateRetailServices();
        var partner = await retail.CreateAsync("Reset Partner", 30m);
        var item = await retail.ReceiveItemAsync(new ReceiptLine("Reset GPU", "New", 1, 1000m, 2000m, PartnerId: partner.Id));
        await retail.CompletedSaleAsync(RetailMoney.PaidSale(item, 2000m));
        await retail.Expenses.CreateExpenseAsync(
            new ExpenseCreateRequest(new DateOnly(2026, 10, 15), 100m, "إيجار", ExpenseClassification.GeneralOverhead, "Paid by partner",
                null, null, null, MoneyAccountId: null, PaidByPartnerId: partner.Id), ownerId);

        using (var scope = factory.Services.CreateScope())
        {
            var payroll = scope.ServiceProvider.GetRequiredService<StaffPayrollService>();
            await payroll.UpsertSalaryAsync(ownerId, new StaffSalaryUpsertRequest(
                "Owner Staff", "Manager", 5000m, 15, (await retail.AccountAsync()).Id, AutoPostMonthly: true, null, null, true), ownerId, BusinessZone);

            // Publish a customizer revision so we prove append-only layout revisions survive full reset too
            var customizer = scope.ServiceProvider.GetRequiredService<StorefrontCustomizerService>();
            var current = await customizer.GetAdminAsync();
            await customizer.PublishAsync(current.Published, "Phase 8 baseline", current.RowVersion, ownerId);
        }

        // Verify partner_settlements and recurring_expenses exist before reset
        Assert.Equal(1, await SqlCounts.CountAsync(database, "partner_settlements"));
        Assert.Equal(1, await SqlCounts.CountAsync(database, "retail_expenses"));
        Assert.Equal(1, await SqlCounts.CountAsync(database, "recurring_expenses"));
        var auditBefore = await SqlCounts.CountAsync(database, "security_audit_events");

        // Execute DataReset (business + content) with Step-Up OTP
        var stepUp = await AdminApiFactory.StepUpAsync(owner, factory, OwnerEmail);
        var resetResponse = await TestSignIn.PostJsonAsync(owner, "/api/v1/admin/system/reset",
            new { sections = new[] { "business", "content" }, confirm = "RESET" }, stepUp);
        Assert.Equal(HttpStatusCode.OK, resetResponse.StatusCode);
        var result = (await resetResponse.Content.ReadFromJsonAsync<ResetResult>())!;

        // All business & finance rows deleted cleanly with ZERO FK errors, and dangling staff_salaries.recurring_expense_id cleared!
        Assert.Equal(0, await SqlCounts.CountAsync(database, "partner_settlements"));
        Assert.Equal(0, await SqlCounts.CountAsync(database, "retail_expenses"));
        Assert.Equal(0, await SqlCounts.CountAsync(database, "recurring_expenses"));
        Assert.Equal(1, await SqlCounts.CountAsync(database, "staff_salaries"));

        await using (var conn = new NpgsqlConnection(database.ConnectionString))
        {
            await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand("SELECT count(*) FROM staff_salaries WHERE recurring_expense_id IS NOT NULL", conn);
            Assert.Equal(0L, (long)(await cmd.ExecuteScalarAsync())!);
        }

        // Append-only audit logs and customizer revisions are NEVER deleted by DataReset
        Assert.True(await SqlCounts.CountAsync(database, "security_audit_events") > auditBefore);
        Assert.True(await SqlCounts.CountAsync(database, "storefront_layout_revisions") >= 1);

        // Run an independent RestoreDrill on the BeforeReset backup archive in a throwaway PostgreSQL 17 database
        var verifyResponse = await TestSignIn.PostJsonAsync(owner, $"/api/v1/admin/system/backups/{result.BackupRunId}/verify", new { });
        Assert.Equal(HttpStatusCode.OK, verifyResponse.StatusCode);
        var verified = (await verifyResponse.Content.ReadFromJsonAsync<BackupRun>())!;
        Assert.True(verified.VerifyPassed, $"Expected restore drill to pass, error: {verified.VerifyError}");
        Assert.True(verified.VerifyTables > 0);
        Assert.True(verified.VerifyRows > 0);
        Assert.Null(verified.VerifyError);

        // Confirm throwaway restore-check database was dropped cleanly
        await using (var conn = new NpgsqlConnection(database.ConnectionString))
        {
            await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand($"SELECT count(*) FROM pg_database WHERE datname LIKE '{RestoreDrill.DatabasePrefix}%'", conn);
            Assert.Equal(0L, (long)(await cmd.ExecuteScalarAsync())!);
        }
    }

    [Fact]
    public async Task Admin_badges_customizer_and_banners_enforce_strict_role_boundaries()
    {
        var database = await fixture.CreateDatabaseAsync();
        await AdminApiFactory.StaffAsync(database, OwnerEmail, "System.StoreSettings", "Sales.ViewOrders", "Requests.View");
        await AdminApiFactory.StaffAsync(database, TesterEmail, "Storefront.PreviewMaintenance");
        await AdminApiFactory.StaffAsync(database, CashierEmail, "Sales.CreatePOS", "Sales.ViewOrders", "Inventory.View");
        await CustomerAdminTests.CustomerAsync(database, "p8-customer");
        await using var factory = AdminApiFactory.Create(database.ConnectionString);

        using var anon = factory.CreateClient();
        using var customer = await AdminApiFactory.SignedInAsync(factory, CustomerEmail);
        using var tester = await AdminApiFactory.SignedInAsync(factory, TesterEmail);
        using var cashier = await AdminApiFactory.SignedInAsync(factory, CashierEmail);
        using var owner = await AdminApiFactory.SignedInAsync(factory, OwnerEmail);

        // 1. Anonymous gets 401 on protected admin/preview routes
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/v1/admin/badges")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/v1/storefront/layout/preview")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/v1/admin/storefront/customizer")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/v1/admin/content/banners")).StatusCode);

        // 2. Signed-in customer gets 403 on all of them
        Assert.Equal(HttpStatusCode.Forbidden, (await customer.GetAsync("/api/v1/admin/badges")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await customer.GetAsync("/api/v1/storefront/layout/preview")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await customer.GetAsync("/api/v1/admin/storefront/customizer")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await customer.GetAsync("/api/v1/admin/content/banners")).StatusCode);

        // 3. Tester (Storefront.PreviewMaintenance only) CAN read layout preview (no-store), CANNOT touch customizer/banners/badges
        var testerPreview = await tester.GetAsync("/api/v1/storefront/layout/preview");
        Assert.Equal(HttpStatusCode.OK, testerPreview.StatusCode);
        Assert.Contains("no-store", testerPreview.Headers.CacheControl?.ToString() ?? "");
        Assert.Equal(HttpStatusCode.Forbidden, (await tester.GetAsync("/api/v1/admin/storefront/customizer")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await tester.GetAsync("/api/v1/admin/content/banners")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await tester.GetAsync("/api/v1/admin/badges")).StatusCode);

        // 4. Cashier sees orders badge only (requests = null), CANNOT read layout preview or customizer/banners
        var cashierBadges = await cashier.GetAsync("/api/v1/admin/badges");
        Assert.Equal(HttpStatusCode.OK, cashierBadges.StatusCode);
        using (var doc = JsonDocument.Parse(await cashierBadges.Content.ReadAsStringAsync()))
        {
            Assert.Equal(JsonValueKind.Number, doc.RootElement.GetProperty("orders").ValueKind);
            Assert.Equal(JsonValueKind.Null, doc.RootElement.GetProperty("requests").ValueKind);
        }
        Assert.Equal(HttpStatusCode.Forbidden, (await cashier.GetAsync("/api/v1/storefront/layout/preview")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await cashier.GetAsync("/api/v1/admin/storefront/customizer")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await cashier.GetAsync("/api/v1/admin/content/banners")).StatusCode);

        // 5. Owner with System.StoreSettings accesses all cleanly
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync("/api/v1/admin/storefront/customizer")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync("/api/v1/admin/content/banners")).StatusCode);
    }
}
