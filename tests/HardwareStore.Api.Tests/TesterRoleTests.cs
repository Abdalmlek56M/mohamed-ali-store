using Microsoft.EntityFrameworkCore;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>The built-in Tester role (migration M70): read-only maintenance preview and scheduled item inspection.</summary>
[Trait("Category", "RequiresDocker")]
public sealed class TesterRoleTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private static readonly string[] Expected =
        ["Catalog.View", "Inventory.View", "Storefront.PreviewMaintenance"];

    [Fact]
    public async Task Migrations_create_the_tester_role_with_exactly_its_permissions_and_grant_preview_to_owner()
    {
        var database = await fixture.CreateDatabaseAsync();
        await database.CreateService().BootstrapAsync(new("mas-owner", "owner@example.test", "Mohamed Ali Owner"));
        await using var identity = database.CreateIdentityContext();

        var tester = await identity.Roles.Include(item => item.RolePermissions).SingleAsync(item => item.Code == "Tester");
        Assert.Equal("مُختبر النظام", tester.Name);
        Assert.Equal(Expected, tester.RolePermissions.Select(item => item.PermissionCode).Order(StringComparer.Ordinal));

        var owner = await identity.Roles.Include(item => item.RolePermissions).SingleAsync(item => item.Code == "Owner");
        Assert.Contains(owner.RolePermissions, rp => rp.PermissionCode == "Storefront.PreviewMaintenance");
    }
}
