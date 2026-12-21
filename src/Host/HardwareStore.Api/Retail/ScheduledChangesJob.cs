using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Pure boundary math for scheduled storefront transitions (items, assemblies, banners, offers) so tests can verify
/// timing without spinning up a hosted loop.
/// </summary>
public static class ScheduledTransitionRules
{
    public static readonly TimeSpan MaxSleep = TimeSpan.FromMinutes(5);

    public static StoreChanges.Area DueAreas(DateTimeOffset now, DateTimeOffset? nextCatalog, DateTimeOffset? nextContent)
    {
        var areas = StoreChanges.Area.None;
        if (nextCatalog is DateTimeOffset catalogAt && catalogAt <= now) areas |= StoreChanges.Area.Catalog;
        if (nextContent is DateTimeOffset contentAt && contentAt <= now) areas |= StoreChanges.Area.Content;
        return areas;
    }

    public static TimeSpan NextWait(DateTimeOffset now, DateTimeOffset? nextCatalog, DateTimeOffset? nextContent, TimeSpan? maxSleep = null)
    {
        var cap = maxSleep ?? MaxSleep;
        var earliest = Earliest(nextCatalog, nextContent);
        if (earliest is null) return cap;
        var remaining = earliest.Value - now;
        if (remaining <= TimeSpan.Zero) return TimeSpan.Zero;
        return remaining < cap ? remaining : cap;
    }

    public static DateTimeOffset? Earliest(params DateTimeOffset?[] candidates)
    {
        DateTimeOffset? best = null;
        foreach (var candidate in candidates)
        {
            if (candidate is null) continue;
            if (best is null || candidate.Value < best.Value) best = candidate.Value;
        }
        return best;
    }
}

/// <summary>
/// Publishes catalog/content invalidation keys when a scheduled product, build, offer, or banner crosses its start/end
/// timestamp without an admin save. Queries PostgreSQL only on startup, after a relevant write, or once every 5 minutes.
/// </summary>
public sealed class ScheduledChangesJob(
    IDbContextFactory<RetailDbContext> retailFactory,
    IDbContextFactory<StorefrontDbContext> storefrontFactory,
    StoreChanges changes,
    ILogger<ScheduledChangesJob> logger,
    TimeProvider? timeProvider = null) : BackgroundService
{
    private readonly TimeProvider _clock = timeProvider ?? TimeProvider.System;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var since = _clock.GetUtcNow();
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                since = await RunCycleAsync(changes, _clock, since, LoadNextBoundariesAsync, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception exception)
            {
                logger.LogError(exception, "Scheduled storefront transition check failed.");
                try { await Task.Delay(TimeSpan.FromSeconds(30), _clock, stoppingToken); }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            }
        }
    }

    internal static async Task<DateTimeOffset> RunCycleAsync(
        StoreChanges signals, TimeProvider clock, DateTimeOffset since,
        Func<DateTimeOffset, CancellationToken, Task<(DateTimeOffset? Catalog, DateTimeOffset? Content)>> load,
        CancellationToken cancellationToken)
    {
        var changed = signals.ScheduleChanged;
        var started = clock.GetUtcNow();
        var (catalog, content) = await load(since, cancellationToken);
        var wait = ScheduledTransitionRules.NextWait(clock.GetUtcNow(), catalog, content);
        if (wait > TimeSpan.Zero)
        {
            try { await changed.WaitAsync(wait, clock, cancellationToken); }
            catch (TimeoutException) { /* Scheduled boundary or periodic refresh. */ }
        }

        var now = clock.GetUtcNow();
        var due = ScheduledTransitionRules.DueAreas(now, catalog, content);
        // Recheck the interval covered by the query if a concurrent edit changed the schedule.
        var rescan = changed.IsCompleted;
        if (due != StoreChanges.Area.None) signals.Publish(due);
        return rescan ? started : now;
    }

    internal async Task<(DateTimeOffset? NextCatalog, DateTimeOffset? NextContent)> LoadNextBoundariesAsync(
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        await using var retail = await retailFactory.CreateDbContextAsync(cancellationToken);
        var nextItemPublish = await retail.StockItems.AsNoTracking()
            .Where(StockItemRules.PublishedFilter)
            .Where(item => item.PublishAtUtc != null && item.PublishAtUtc > now)
            .MinAsync(item => item.PublishAtUtc, cancellationToken);
        var nextItemUnpublish = await retail.StockItems.AsNoTracking()
            .Where(StockItemRules.PublishedFilter)
            .Where(item => item.UnpublishAtUtc != null && item.UnpublishAtUtc > now)
            .MinAsync(item => item.UnpublishAtUtc, cancellationToken);
        var nextBuildPublish = await retail.Assemblies.AsNoTracking()
            .Where(build => build.Status == AssemblyStatus.Published && build.PublishAtUtc != null && build.PublishAtUtc > now)
            .MinAsync(build => build.PublishAtUtc, cancellationToken);
        var nextBuildUnpublish = await retail.Assemblies.AsNoTracking()
            .Where(build => build.Status == AssemblyStatus.Published && build.UnpublishAtUtc != null && build.UnpublishAtUtc > now)
            .MinAsync(build => build.UnpublishAtUtc, cancellationToken);

        await using var storefront = await storefrontFactory.CreateDbContextAsync(cancellationToken);
        var nextOfferStart = await storefront.Offers.AsNoTracking()
            .Where(offer => offer.Status == OfferStatus.Published && offer.StartsAtUtc > now)
            .MinAsync(offer => (DateTimeOffset?)offer.StartsAtUtc, cancellationToken);
        var nextOfferEnd = await storefront.Offers.AsNoTracking()
            .Where(offer => offer.Status == OfferStatus.Published && offer.EndsAtUtc != null && offer.EndsAtUtc > now)
            .MinAsync(offer => offer.EndsAtUtc, cancellationToken);
        var nextBannerStart = await storefront.StoreBanners.AsNoTracking()
            .Where(banner => banner.IsActive && banner.StartsAtUtc != null && banner.StartsAtUtc > now)
            .MinAsync(banner => banner.StartsAtUtc, cancellationToken);
        var nextBannerEnd = await storefront.StoreBanners.AsNoTracking()
            .Where(banner => banner.IsActive && banner.EndsAtUtc != null && banner.EndsAtUtc > now)
            .MinAsync(banner => banner.EndsAtUtc, cancellationToken);

        var nextCatalog = ScheduledTransitionRules.Earliest(
            nextItemPublish, nextItemUnpublish, nextBuildPublish, nextBuildUnpublish, nextOfferStart, nextOfferEnd);
        var nextContent = ScheduledTransitionRules.Earliest(
            nextOfferStart, nextOfferEnd, nextBannerStart, nextBannerEnd);
        return (nextCatalog, nextContent);
    }
}
