using HardwareStore.Modules.Catalog;
using Xunit;

namespace HardwareStore.Api.Tests;

public sealed class Phase12MediaGuardTests
{
    [Theory]
    [InlineData("products/id/photo.webp", true)]
    [InlineData("products/some..id/photo.WEBP", true)]
    [InlineData("products/../private/photo.webp", false)]
    [InlineData("products/./photo.webp", false)]
    [InlineData("products//photo.webp", false)]
    [InlineData("products/id\\photo.webp", false)]
    [InlineData("products/%2E%2E/private/photo.webp", false)]
    [InlineData("private/receipts/photo.webp", false)]
    public void Public_webp_keys_require_canonical_path_segments(string key, bool expected) =>
        Assert.Equal(expected, CatalogMediaKeys.IsPublicWebp(key));

    [Fact]
    public async Task Calling_cleanup_directly_cannot_bypass_the_disabled_setting()
    {
        var service = CreateMaintenance(cleanupEnabled: false);
        var token = CatalogMediaMaintenanceService.ComputePreviewToken([]);

        await Assert.ThrowsAsync<CatalogConflictException>(() => service.CleanupOrphansAsync(token));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("  ")]
    public async Task Calling_cleanup_directly_requires_a_preview_token(string? token)
    {
        var service = CreateMaintenance(cleanupEnabled: true);

        var exception = await Assert.ThrowsAsync<CatalogValidationException>(() => service.CleanupOrphansAsync(token));

        Assert.Contains("previewToken", exception.Errors.Keys);
    }

    // These validation failures must be returned before the database or storage is accessed.
    private static CatalogMediaMaintenanceService CreateMaintenance(bool cleanupEnabled) =>
        new(null!, null!, new CatalogMediaOptions { RootPath = ".", OrphanCleanupEnabled = cleanupEnabled }, TimeProvider.System, []);
}
