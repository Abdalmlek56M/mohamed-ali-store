using System.Net;
using System.Net.Http.Json;
using static HardwareStore.Api.Tests.RetailReceipts;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>The built-in cashier role (migration M49): counter sales and pickup hand-over, no purchase prices.</summary>
[Trait("Category", "RequiresDocker")]
public sealed class CashierRoleTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly string[] Expected =
        ["Catalog.View", "Inventory.View", "Sales.CreatePOS", "Sales.FulfillStorePickup", "Sales.ViewCustomerContact", "Sales.ViewOrders"];

    [Fact]
    public async Task Migrations_create_the_cashier_role_with_exactly_its_permissions()
    {
        var database = await fixture.CreateDatabaseAsync();
        await using var identity = database.CreateIdentityContext();

        var role = await identity.Roles.Include(item => item.RolePermissions).SingleAsync(item => item.Code == "Cashier");

        Assert.Equal("كاشير", role.Name);
        Assert.Equal(Expected, role.RolePermissions.Select(item => item.PermissionCode).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task A_cashier_can_use_the_pos_but_not_see_costs()
    {
        var database = await fixture.CreateDatabaseAsync();
        await database.CreateRetailServices().ReceiveUnitsAsync(new ReceiveRequest(Guid.NewGuid(), null,
            new ReceiptSource("Cashier Supplier", "Supplier", "Component", new DateOnly(2026, 11, 1)),
            [new ReceiptLine("Cashier GPU", "New", 1, 700m, 1200m, ProductId: Guid.NewGuid())]), Guid.NewGuid());
        await EmailCodeSignInTests.CreateAccountAsync(database, "cashier@example.test", verified: true, active: true, roleCode: "Cashier");
        await using var factory = new IdentityLoginApiFactory(database.ConnectionString, configureTestServices: services =>
        {
            services.RemoveAll<IDbContextFactory<RetailDbContext>>();
            services.AddDbContextFactory<RetailDbContext>(options => options.UseNpgsql(database.ConnectionString));
            services.RemoveAll<IDbContextFactory<StorefrontDbContext>>();
            services.AddDbContextFactory<StorefrontDbContext>(options => options.UseNpgsql(database.ConnectionString));
            services.RemoveAll<IDbContextFactory<CatalogDbContext>>();
            services.AddDbContextFactory<CatalogDbContext>(options => options.UseNpgsql(database.ConnectionString));
        });
        using var client = factory.CreatePreflightedClient(new() { HandleCookies = true });
        await TestSignIn.SignInAsync(client, factory.Services, "cashier@example.test");

        using var csrfResponse = await client.GetAsync("/api/v1/identity/antiforgery");
        var csrf = (await csrfResponse.Content.ReadFromJsonAsync<CsrfPayload>())!.RequestToken;
        using var preview = new HttpRequestMessage(HttpMethod.Post, "/api/v1/admin/retail/pos/preview") { Content = JsonContent.Create(new { }) };
        preview.Headers.Add("X-CSRF-TOKEN", csrf);
        using var previewResponse = await client.SendAsync(preview);

        Assert.Equal(HttpStatusCode.BadRequest, previewResponse.StatusCode);
        var units = await client.GetFromJsonAsync<List<UnitView>>("/api/v1/admin/retail/units");
        Assert.Null(Assert.Single(units!).AcquisitionCost);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/admin/retail/partners")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/admin/retail/reports/business")).StatusCode);
    }

    private sealed record CsrfPayload(string RequestToken);
}
