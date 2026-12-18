using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;

/// <summary>
/// Short-lived, revision-aware in-process cache for small shared lookup maps read on every public catalog page
/// (active offers and category price-option switches). Checkout and POS always bypass this cache and read PostgreSQL directly.
/// </summary>
public sealed class StoreReadCache(StoreChanges changes, TimeProvider? timeProvider = null)
{
    private static readonly TimeSpan Ttl = TimeSpan.FromSeconds(3);
    private readonly TimeProvider _clock = timeProvider ?? TimeProvider.System;
    private readonly SemaphoreSlim _offerGate = new(1, 1);
    private readonly SemaphoreSlim _priceOptionGate = new(1, 1);
    private readonly SemaphoreSlim _conditionCountGate = new(1, 1);

    private Entry<ActiveOfferMap>? _offers;
    private Entry<PriceOptionRule>? _priceOptions;
    private Entry<StoreConditionCounts>? _conditionCounts;

    private sealed record Entry<T>(string Revision, DateTimeOffset ExpiresAtUtc, T Value);

    public async Task<StoreConditionCounts> GetUnfilteredConditionCountsAsync(
        Func<CancellationToken, Task<StoreConditionCounts>> loader,
        CancellationToken cancellationToken)
    {
        var revision = changes.CatalogKey;
        var now = _clock.GetUtcNow();
        var cached = Volatile.Read(ref _conditionCounts);
        if (cached is not null && cached.Revision == revision && cached.ExpiresAtUtc > now)
            return cached.Value;

        await _conditionCountGate.WaitAsync(cancellationToken);
        try
        {
            revision = changes.CatalogKey;
            now = _clock.GetUtcNow();
            cached = Volatile.Read(ref _conditionCounts);
            if (cached is not null && cached.Revision == revision && cached.ExpiresAtUtc > now)
                return cached.Value;

            var value = await loader(cancellationToken);
            Volatile.Write(ref _conditionCounts, new Entry<StoreConditionCounts>(revision, now + Ttl, value));
            return value;
        }
        finally
        {
            _conditionCountGate.Release();
        }
    }

    public async Task<ActiveOfferMap> GetActiveOffersAsync(OfferService offers, CancellationToken cancellationToken)
    {
        var revision = changes.ContentKey;
        var now = _clock.GetUtcNow();
        var cached = Volatile.Read(ref _offers);
        if (cached is not null && cached.Revision == revision && cached.ExpiresAtUtc > now)
            return cached.Value;

        await _offerGate.WaitAsync(cancellationToken);
        try
        {
            revision = changes.ContentKey;
            now = _clock.GetUtcNow();
            cached = Volatile.Read(ref _offers);
            if (cached is not null && cached.Revision == revision && cached.ExpiresAtUtc > now)
                return cached.Value;

            var value = await offers.GetActiveOfferMapAsync(cancellationToken);
            Volatile.Write(ref _offers, new Entry<ActiveOfferMap>(revision, now + Ttl, value));
            return value;
        }
        finally
        {
            _offerGate.Release();
        }
    }

    public async Task<PriceOptionRule> GetPriceOptionsAsync(Func<CancellationToken, Task<PriceOptionRule>> loader, CancellationToken cancellationToken)
    {
        var revision = changes.SettingsKey;
        var now = _clock.GetUtcNow();
        var cached = Volatile.Read(ref _priceOptions);
        if (cached is not null && cached.Revision == revision && cached.ExpiresAtUtc > now)
            return cached.Value;

        await _priceOptionGate.WaitAsync(cancellationToken);
        try
        {
            revision = changes.SettingsKey;
            now = _clock.GetUtcNow();
            cached = Volatile.Read(ref _priceOptions);
            if (cached is not null && cached.Revision == revision && cached.ExpiresAtUtc > now)
                return cached.Value;

            var value = await loader(cancellationToken);
            Volatile.Write(ref _priceOptions, new Entry<PriceOptionRule>(revision, now + Ttl, value));
            return value;
        }
        finally
        {
            _priceOptionGate.Release();
        }
    }
}
