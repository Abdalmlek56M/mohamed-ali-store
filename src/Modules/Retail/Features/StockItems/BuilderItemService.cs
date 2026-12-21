using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Stock items for the PC builder: published items within their active schedule only, never cost, serial or internal note.</summary>
public sealed class BuilderItemService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider? timeProvider = null,
    IPriceLabelSource? priceLabels = null)
{
    private readonly TimeProvider _clock = timeProvider ?? TimeProvider.System;
    private const int MaxPageSize = 60;

    private async Task<PriceLabelRule> LabelsAsync(CancellationToken cancellationToken) =>
        priceLabels is null ? PriceLabelRule.Empty : await priceLabels.LoadAsync(cancellationToken);

    private IQueryable<StockItem> VisibleItems(RetailDbContext db)
    {
        var now = _clock.GetUtcNow().ToUniversalTime();
        return db.StockItems.AsNoTracking()
            .Where(StockItemRules.PublishedFilter)
            .Where(item => (item.PublishAtUtc == null || item.PublishAtUtc <= now)
                && (item.UnpublishAtUtc == null || item.UnpublishAtUtc > now));
    }

    /// <summary>Options of a builder slot: available first, then the cheapest in-build price, then the newest.</summary>
    public async Task<PagedResult<BuilderItemView>> ListOptionsAsync(IReadOnlyCollection<Guid> categoryIds, string? condition, string? search, int page,
        int pageSize, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var items = VisibleItems(db).Matching(search, includeSerials: false)
            .Where(item => item.CategoryId != null && categoryIds.Contains(item.CategoryId.Value));
        if (!string.IsNullOrWhiteSpace(condition))
        {
            var parsed = StockCondition.Parse(condition);
            items = items.Where(item => item.Condition == parsed);
        }
        var total = await items.CountAsync(cancellationToken);
        (page, pageSize) = PageRequest.Of(page, pageSize, MaxPageSize);
        var rows = await items
            .Select(item => new { Item = item, Available = item.Units.Count(unit => unit.Status == UnitStatus.Available) })
            .OrderByDescending(row => (row.Item.MaxDisplayedCount == null || row.Item.MaxDisplayedCount > 0) && row.Available > 0)
            .ThenBy(row => row.Item.Price).ThenByDescending(row => row.Item.CreatedAtUtc)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(cancellationToken);
        var labels = await LabelsAsync(cancellationToken);
        return new PagedResult<BuilderItemView>(
            rows.Select(row => View(row.Item, StockItemRules.DisplayedAvailable(row.Available, row.Item.MaxDisplayedCount), labels)).ToList(),
            page, pageSize, total);
    }

    /// <summary>The published items with these codes; a code that is missing, unscheduled or not published is simply absent.</summary>
    public async Task<IReadOnlyList<BuilderItemView>> GetByCodesAsync(IReadOnlyCollection<string> codes, CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await VisibleItems(db).Where(item => codes.Contains(item.Code))
            .Select(item => new { Item = item, Available = item.Units.Count(unit => unit.Status == UnitStatus.Available) })
            .ToListAsync(cancellationToken);
        var labels = await LabelsAsync(cancellationToken);
        return rows.Select(row => View(row.Item, StockItemRules.DisplayedAvailable(row.Available, row.Item.MaxDisplayedCount), labels)).ToList();
    }

    /// <summary>
    /// "Edit this build": for each part of a published build (Reserved or DisplayOnly), the same model from free published stock
    /// (the build itself stays untouched). Prefers the same condition, then the lowest in-build price.
    /// </summary>
    public async Task<BuildMatchView> MatchBuildAsync(string buildCode, CancellationToken cancellationToken = default)
    {
        if (!PublicCode.TryNormalize(buildCode, PublicCode.Build, out var code)) throw BuildNotFound();
        var now = _clock.GetUtcNow().ToUniversalTime();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var build = await db.Assemblies.AsNoTracking().WithUnits()
            .SingleOrDefaultAsync(assembly => assembly.Code == code && assembly.Status == AssemblyStatus.Published
                && (assembly.PublishAtUtc == null || assembly.PublishAtUtc <= now)
                && (assembly.UnpublishAtUtc == null || assembly.UnpublishAtUtc > now), cancellationToken)
            ?? throw BuildNotFound();

        List<(string ModelName, string ModelKey, string Condition, Guid? CategoryId, string SortKey)> targets;
        if (build.StockMode == AssemblyStockMode.DisplayOnly)
        {
            var linkedIds = build.PlannedParts.Where(p => p.StockItemId is not null).Select(p => p.StockItemId!.Value).Distinct().ToList();
            var linkedItems = linkedIds.Count == 0
                ? new Dictionary<Guid, StockItem>()
                : await db.StockItems.AsNoTracking().Where(s => linkedIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, cancellationToken);
            targets = build.PlannedParts.Select(part =>
            {
                StockItem? stockItem = part.StockItemId is Guid sid && linkedItems.TryGetValue(sid, out var found) ? found : null;
                var modelName = stockItem?.ModelName ?? part.Name;
                var modelKey = stockItem?.ModelKey ?? ModelName.Key(part.Name);
                var condition = stockItem?.Condition ?? StockCondition.New;
                var categoryId = stockItem?.CategoryId ?? part.CategoryId;
                return (modelName, modelKey, condition, categoryId, stockItem?.Code ?? part.Name);
            }).OrderBy(entry => entry.Item5, StringComparer.Ordinal).ToList();
        }
        else
        {
            targets = build.Units.OrderBy(link => link.Unit.StockItem.Code, StringComparer.Ordinal)
                .Select(link => (link.Unit.Name, link.Unit.StockItem.ModelKey, link.Unit.Condition, link.Unit.StockItem.CategoryId, link.Unit.StockItem.Code))
                .ToList();
        }

        var modelKeys = targets.Select(t => t.ModelKey).Where(k => k.Length > 0).Distinct().ToList();
        var rows = modelKeys.Count == 0
            ? []
            : await VisibleItems(db).Where(item => modelKeys.Contains(item.ModelKey))
                .Select(item => new { Item = item, Available = item.Units.Count(unit => unit.Status == UnitStatus.Available) })
                .Where(row => (row.Item.MaxDisplayedCount == null || row.Item.MaxDisplayedCount > 0) && row.Available > 0).ToListAsync(cancellationToken);
        var labels = await LabelsAsync(cancellationToken);
        var parts = targets.Select(target =>
        {
            var best = rows.Where(row => row.Item.ModelKey == target.ModelKey)
                .OrderByDescending(row => row.Item.Condition == target.Condition).ThenBy(row => row.Item.Price)
                .FirstOrDefault();
            return new BuildPartMatch(target.ModelName, target.Condition, target.CategoryId,
                best is null ? null : View(best.Item, StockItemRules.DisplayedAvailable(best.Available, best.Item.MaxDisplayedCount), labels));
        }).ToList();
        return new BuildMatchView(build.Code, build.PublicTitleAr ?? build.PublicTitleEn ?? build.Name, build.Usage, parts);
    }

    /// <summary>Host-only pricing metadata (ProductId, FIFO available units with costs for OfferPriceFloor, and own price options).</summary>
    public async Task<IReadOnlyDictionary<Guid, BuilderItemPricingMeta>> GetPricingMetaAsync(IReadOnlyCollection<Guid> stockItemIds,
        CancellationToken cancellationToken = default)
    {
        if (stockItemIds.Count == 0) return new Dictionary<Guid, BuilderItemPricingMeta>();
        var ids = stockItemIds.Distinct().ToArray();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var rows = await db.StockItems.AsNoTracking()
            .Where(item => ids.Contains(item.Id))
            .Select(item => new
            {
                item.Id,
                item.ProductId,
                item.OffersAlone,
                item.OffersWithBoard,
                item.OffersInBuild
            })
            .ToListAsync(cancellationToken);
        var availableUnits = await db.Units.AsNoTracking()
            .Where(unit => ids.Contains(unit.StockItemId) && unit.Status == UnitStatus.Available)
            .OrderBy(unit => unit.ReceivedAtUtc)
            .ThenBy(unit => unit.Id)
            .Select(unit => new { unit.StockItemId, unit.Id, unit.AcquisitionCost })
            .ToListAsync(cancellationToken);
        var unitsByItem = availableUnits
            .GroupBy(u => u.StockItemId)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<BuilderAvailableUnitMeta>)g.Select(u => new BuilderAvailableUnitMeta(u.Id, u.AcquisitionCost)).ToList());
        return rows.ToDictionary(
            row => row.Id,
            row =>
            {
                var fifo = unitsByItem.GetValueOrDefault(row.Id) ?? [];
                decimal? minCost = fifo.Count == 0 ? null : fifo.Min(u => u.AcquisitionCost);
                return new BuilderItemPricingMeta(row.Id, row.ProductId, minCost,
                    StockItemRules.OwnPriceOptions(row.OffersAlone, row.OffersWithBoard, row.OffersInBuild),
                    fifo);
            });
    }

    private static BuilderItemView View(StockItem item, int available, PriceLabelRule labels) =>
        new(item.Id, item.Code, item.ModelName, item.Condition, item.CategoryId, item.WarrantyLabel,
            StockItemRules.Prices(item.Price, item.WithBoardExtra, item.AloneExtra), available,
            item.Photos.FirstOrDefault()?.ThumbnailStorageKey, item.Specs,
            PriceLabels: labels.EffectiveForItem(item.CategoryId, item.PriceLabels));

    private static RetailException BuildNotFound() => new(404, "The build was not found.");
}
