using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Model-level stock questions for notify-me: which model an MA code is, and which models can be bought right now.</summary>
public sealed class StockModelLookupService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider? timeProvider = null)
{
    private readonly TimeProvider _clock = timeProvider ?? TimeProvider.System;

    /// <summary>Current display names for one audit page. No prices, stock levels or per-row queries.</summary>
    public async Task<IReadOnlyDictionary<Guid, string>> NamesAsync(Guid[] ids, CancellationToken cancellationToken)
    {
        if (ids.Length == 0) return new Dictionary<Guid, string>();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.StockItems.AsNoTracking().Where(item => ids.Contains(item.Id))
            .Select(item => new { item.Id, item.ModelName }).ToDictionaryAsync(item => item.Id, item => item.ModelName, cancellationToken);
    }

    public async Task<StockModelRef?> FindByCodeAsync(string code, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await db.StockItems.AsNoTracking().Where(item => item.Code == code)
            .Select(item => new StockModelRef(item.ModelName, item.ModelKey, item.CategoryId)).SingleOrDefaultAsync(cancellationToken);
    }

    /// <summary>
    /// For each model key that has a published item (within its active schedule window) with an available unit:
    /// its cheapest such item per condition, cheapest first. Models with none are missing.
    /// </summary>
    public async Task<IReadOnlyDictionary<string, IReadOnlyList<AvailableModelItem>>> FindAvailableAsync(IReadOnlyCollection<string> modelKeys,
        CancellationToken cancellationToken = default)
    {
        if (modelKeys.Count == 0) return new Dictionary<string, IReadOnlyList<AvailableModelItem>>();
        var keys = modelKeys.ToArray();
        var now = _clock.GetUtcNow().ToUniversalTime();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.StockItems.AsNoTracking().Where(StockItemRules.PublishedFilter)
            .Where(item => (item.PublishAtUtc == null || item.PublishAtUtc <= now)
                && (item.UnpublishAtUtc == null || item.UnpublishAtUtc > now))
            .Where(item => keys.Contains(item.ModelKey)).Where(StockItemRules.DisplayedInStockFilter)
            .OrderBy(item => item.Price).ThenBy(item => item.Code)
            .Select(item => new AvailableModelItem(item.ModelKey, item.Code, item.ModelName, item.Condition)).ToListAsync(cancellationToken);
        return rows.GroupBy(row => row.ModelKey).ToDictionary(group => group.Key,
            group => (IReadOnlyList<AvailableModelItem>)group.DistinctBy(row => row.Condition).ToList());
    }
}
