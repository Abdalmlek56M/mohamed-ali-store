using System.Net;
using System.Net.Http.Json;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace HardwareStore.Api.Tests;

[Trait("Category", "RequiresDocker")]
public sealed class Phase11BannerTests(OwnerBootstrapPostgreSqlFixture fixture)
    : IClassFixture<OwnerBootstrapPostgreSqlFixture>
{
    private const string PublicPath = "/api/v1/content/banners";
    private const string AdminPath = "/api/v1/admin/content/banners";

    [Theory]
    [InlineData(1, 2)]
    [InlineData(7, 3)]
    public async Task Public_schedule_uses_cairo_offsets_and_hides_expired_and_inactive_banners(int month, int cairoOffset)
    {
        var database = await fixture.CreateDatabaseAsync();
        var start = new DateTimeOffset(2026, month, 10, 12, 0, 0, TimeSpan.FromHours(cairoOffset));
        var end = start.AddMinutes(1);
        var clock = new MutableTimeProvider(start.ToUniversalTime().AddSeconds(-1));
        await using var factory = AdminApiFactory.Create(database.ConnectionString, services =>
        {
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(clock);
        });
        using var publicClient = factory.CreatePreflightedClient(new() { HandleCookies = false });
        using var scope = factory.Services.CreateScope();
        var banners = scope.ServiceProvider.GetRequiredService<BannerService>();
        var scheduled = await banners.CreateAsync(Input("Scheduled") with { StartsAtUtc = start, EndsAtUtc = end });
        var inactive = await banners.CreateAsync(Input("Inactive") with { IsActive = false });

        var storedStart = Assert.IsType<DateTimeOffset>(scheduled.StartsAtUtc);
        var storedEnd = Assert.IsType<DateTimeOffset>(scheduled.EndsAtUtc);
        Assert.Equal(start.UtcDateTime, storedStart.UtcDateTime);
        Assert.Equal(TimeSpan.Zero, storedStart.Offset);
        Assert.Equal(end.UtcDateTime, storedEnd.UtcDateTime);
        Assert.False((await banners.ListAdminAsync()).Single(banner => banner.Id == inactive.Id).IsActive);
        Assert.Empty(await GetPublicAsync(publicClient));

        clock.Advance(TimeSpan.FromSeconds(1));
        Assert.Equal(scheduled.Id, Assert.Single(await GetPublicAsync(publicClient)).Id);

        clock.Advance(TimeSpan.FromMinutes(1));
        Assert.Empty(await GetPublicAsync(publicClient));

        var invalid = await Assert.ThrowsAsync<StorefrontException>(() =>
            banners.CreateAsync(Input("Invalid") with { StartsAtUtc = start, EndsAtUtc = start.ToUniversalTime() }));
        Assert.Equal(400, invalid.StatusCode);
    }

    [Fact]
    public async Task Partial_reorder_tracks_each_changed_row_and_keeps_unsubmitted_relative_order()
    {
        var database = await fixture.CreateDatabaseAsync();
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 20, 12, 0, 0, TimeSpan.Zero));
        var banners = new BannerService(new ContextFactory(database), clock);
        var first = await banners.CreateAsync(Input("First"));
        clock.Advance(TimeSpan.FromSeconds(1));
        var second = await banners.CreateAsync(Input("Second"));
        var last = await banners.CreateAsync(Input("Last") with { SortOrder = 2 });
        clock.Advance(TimeSpan.FromSeconds(1));

        var ordered = await banners.ReorderAsync([last.Id, last.Id, Guid.NewGuid()]);

        Assert.Equal(new[] { last.Id, second.Id, first.Id }, ordered.Select(banner => banner.Id));
        Assert.Equal(new[] { 0, 1, 2 }, ordered.Select(banner => banner.SortOrder));
        Assert.Equal(second.RowVersion + 1, ordered[1].RowVersion);
        Assert.Equal(clock.GetUtcNow(), ordered[1].UpdatedAtUtc);
        Assert.Equal(first.RowVersion + 1, ordered[2].RowVersion);

        var staleUpdate = new StoreBannerUpdateRequest(first.TitleAr, "Changed", null, null, null, null,
            null, null, null, null, first.SortOrder, first.IsActive, null, null, first.RowVersion);
        var conflict = await Assert.ThrowsAsync<StorefrontException>(() => banners.UpdateAsync(first.Id, staleUpdate));
        Assert.Equal(409, conflict.StatusCode);
        var unchanged = await banners.ReorderAsync(ordered.Select(banner => banner.Id).ToList());
        Assert.Equal(ordered.Select(banner => banner.RowVersion), unchanged.Select(banner => banner.RowVersion));
    }

    [Fact]
    public async Task Removing_images_keeps_referenced_assets_until_the_last_banner_is_deleted()
    {
        var database = await fixture.CreateDatabaseAsync();
        var root = Path.Combine(Path.GetTempPath(), $"mas-banner-tests-{Guid.NewGuid():N}");
        try
        {
            await using var factory = AdminApiFactory.Create(database.ConnectionString, services =>
            {
                services.RemoveAll<CatalogMediaOptions>();
                services.AddSingleton(new CatalogMediaOptions { RootPath = root });
            });
            const string adminEmail = "phase11-banners@example.test";
            await AdminApiFactory.StaffAsync(database, adminEmail, "System.StoreSettings");
            using var admin = await AdminApiFactory.SignedInAsync(factory, adminEmail);
            using var publicClient = factory.CreatePreflightedClient(new() { HandleCookies = false });
            using var denied = await publicClient.GetAsync(AdminPath);
            Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);

            using var scope = factory.Services.CreateScope();
            var banners = scope.ServiceProvider.GetRequiredService<BannerService>();
            var first = await banners.CreateAsync(Input("First"));
            var second = await banners.CreateAsync(Input("Second") with { IsActive = false });
            var key = $"banners/{first.Id:N}/{Guid.NewGuid():N}.webp";
            var path = Path.Combine(root, key.Replace('/', Path.DirectorySeparatorChar));
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await File.WriteAllBytesAsync(path, [1, 2, 3]);
            await banners.SetImageAsync(first.Id, key);
            await banners.SetMobileImageAsync(second.Id, key);

            using var removed = await TestSignIn.SendJsonAsync(admin, HttpMethod.Delete, $"{AdminPath}/{first.Id}/image", null);
            Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
            var edited = Assert.IsType<StoreBannerView>(await removed.Content.ReadFromJsonAsync<StoreBannerView>());
            Assert.Null(edited.ImageStorageKey);
            Assert.True(File.Exists(path));

            using var deleted = await TestSignIn.SendJsonAsync(admin, HttpMethod.Delete, $"{AdminPath}/{second.Id}", null);
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            Assert.False(File.Exists(path));
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, recursive: true);
        }
    }

    private static async Task<StoreBannerView[]> GetPublicAsync(HttpClient client) =>
        Assert.IsType<StoreBannerView[]>(await client.GetFromJsonAsync<StoreBannerView[]>(PublicPath));

    private static StoreBannerInput Input(string title) =>
        new("عنوان", title, null, null, null, null, null, null, null, null, 0, true, null, null);

    private sealed class ContextFactory(OwnerBootstrapDatabase database) : IDbContextFactory<StorefrontDbContext>
    {
        public StorefrontDbContext CreateDbContext() => database.CreateStorefrontContext();
    }
}
