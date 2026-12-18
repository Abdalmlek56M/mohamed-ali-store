using Xunit;
using static StoreChanges.Area;

namespace HardwareStore.Api.Tests;

public sealed class StoreChangesTests
{
    [Theory]
    [InlineData("/api/v1/admin/retail/pos/preview", None)]
    [InlineData("/api/v1/store/quote", None)]
    [InlineData("/api/v1/orders", Orders)]
    [InlineData("/api/v1/requests", Orders)]
    [InlineData("/api/v1/admin/requests/123", Orders)]
    [InlineData("/api/v1/admin/retail/pos/sales", Orders | Catalog)]
    [InlineData("/api/v1/admin/retail/orders/123/status", Orders | Catalog)]
    [InlineData("/api/v1/admin/purchasing/purchases/123/receive", Catalog)]
    [InlineData("/api/v1/admin/purchasing/purchases/123/payments", None)]
    [InlineData("/api/v1/admin/retail/stock-items/123", Catalog)]
    [InlineData("/api/v1/admin/retail/stocktakes/123/complete", Catalog)]
    [InlineData("/api/v1/admin/retail/stocktakes/123/scan", None)]
    [InlineData("/api/v1/admin/content/banners", Content)]
    [InlineData("/api/v1/admin/content/faqs", Content)]
    [InlineData("/api/v1/admin/content/offers", Catalog | Content)]
    [InlineData("/api/v1/admin/storefront/settings/payment", Catalog | Settings)]
    [InlineData("/api/v1/admin/storefront/settings/invoice", Settings)]
    [InlineData("/api/v1/admin/storefront/customizer/draft", None)]
    [InlineData("/api/v1/admin/storefront/customizer/draft/discard", None)]
    [InlineData("/api/v1/admin/storefront/customizer/publish", Settings | Content)]
    [InlineData("/api/v1/admin/storefront/customizer/rollback", Settings | Content)]
    public void Invalidations_follow_business_events(string path, StoreChanges.Area expected) =>
        Assert.Equal(expected, StoreChanges.Affected(path));

    [Fact]
    public void Scheduled_transition_rules_trigger_due_areas_and_bound_sleep()
    {
        var now = new DateTimeOffset(2026, 12, 18, 12, 0, 0, TimeSpan.Zero);
        Assert.Equal(None, ScheduledTransitionRules.DueAreas(now, now.AddMinutes(2), now.AddMinutes(5)));
        Assert.Equal(Catalog, ScheduledTransitionRules.DueAreas(now, now, now.AddMinutes(1)));
        Assert.Equal(Catalog | Content, ScheduledTransitionRules.DueAreas(now, now.AddSeconds(-1), now));
        Assert.Equal(TimeSpan.FromSeconds(45), ScheduledTransitionRules.NextWait(now, now.AddSeconds(45), now.AddMinutes(3)));
        Assert.Equal(ScheduledTransitionRules.MaxSleep, ScheduledTransitionRules.NextWait(now, now.AddHours(2), null));
        Assert.Equal(ScheduledTransitionRules.MaxSleep, ScheduledTransitionRules.NextWait(now, null, null));
    }

    [Fact]
    public async Task StoreReadCache_reuses_within_ttl_and_invalidates_immediately_on_change()
    {
        var clock = new MutableTimeProvider(new DateTimeOffset(2026, 12, 18, 12, 0, 0, TimeSpan.Zero));
        var changes = new StoreChanges();
        var cache = new StoreReadCache(changes, clock);
        var loads = 0;

        Task<HardwareStore.Modules.Retail.StoreConditionCounts> LoadAsync(CancellationToken _)
        {
            loads++;
            return Task.FromResult(new HardwareStore.Modules.Retail.StoreConditionCounts(loads, loads * 2));
        }

        var first = await cache.GetUnfilteredConditionCountsAsync(LoadAsync, CancellationToken.None);
        var second = await cache.GetUnfilteredConditionCountsAsync(LoadAsync, CancellationToken.None);
        Assert.Equal(first, second);
        Assert.Equal(1, loads);

        changes.Publish(Catalog);
        var afterPublish = await cache.GetUnfilteredConditionCountsAsync(LoadAsync, CancellationToken.None);
        Assert.Equal(2, loads);
        Assert.Equal(2, afterPublish.New);

        clock.Advance(TimeSpan.FromSeconds(4));
        var afterTtl = await cache.GetUnfilteredConditionCountsAsync(LoadAsync, CancellationToken.None);
        Assert.Equal(3, loads);
        Assert.Equal(3, afterTtl.New);
    }

    [Fact]
    public async Task Continuous_writes_deliver_latest_revision_without_blocking()
    {
        var changes = new StoreChanges();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        await using var reader = changes.Listen(false, timeout.Token).GetAsyncEnumerator();
        Assert.True(await reader.MoveNextAsync());

        for (var i = 0; i < 25; i++) changes.Publish(Catalog);
        Assert.True(await reader.MoveNextAsync());
        Assert.Equal(changes.CatalogKey, reader.Current.Split('.')[0]);
    }

    [Fact]
    public async Task Orders_do_not_change_the_public_key_and_a_sale_reaches_both_views()
    {
        var changes = new StoreChanges();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        await using var customer = changes.Listen(false, timeout.Token).GetAsyncEnumerator();
        await using var employee = changes.Listen(true, timeout.Token).GetAsyncEnumerator();
        Assert.True(await customer.MoveNextAsync());
        Assert.True(await employee.MoveNextAsync());
        var initial = customer.Current;
        var staff = employee.Current;
        var next = customer.MoveNextAsync().AsTask();
        changes.Publish(Orders);
        Assert.True(await employee.MoveNextAsync());
        Assert.NotEqual(staff, employee.Current);
        Assert.Equal(initial.Split('.')[0], changes.CatalogKey);
        changes.Publish(Orders | Catalog);
        Assert.True(await next);
        Assert.True(await employee.MoveNextAsync());
        Assert.NotEqual(initial, customer.Current);
        Assert.EndsWith(".", customer.Current);
        Assert.Equal(changes.CatalogKey, employee.Current.Split('.')[0]);
        Assert.Equal(changes.CatalogKey, customer.Current.Split('.')[0]);
    }
}
