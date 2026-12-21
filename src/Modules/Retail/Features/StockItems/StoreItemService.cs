using System.Text.Json;
using HardwareStore.Common.Domain;
using HardwareStore.Common.Domain.Paging;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Public storefront view of stock items: only published items, never cost, serial or internal notes.</summary>
public sealed class StoreItemService(IDbContextFactory<RetailDbContext> contextFactory, IPriceOptionSource? priceOptions = null, TimeProvider? timeProvider = null,
    IPriceLabelSource? priceLabels = null)
{
    private readonly TimeProvider _clock = timeProvider ?? TimeProvider.System;
    private const string SortPriceAscending = "price_asc";
    private const string SortPriceDescending = "price_desc";
    private const int MaxPageSize = 60;

    private IQueryable<StockItem> VisibleItems(RetailDbContext db, bool includeScheduled)
    {
        var query = db.StockItems.AsNoTracking().Where(StockItemRules.PublishedFilter);
        if (includeScheduled) return query;
        var now = _clock.GetUtcNow().ToUniversalTime();
        return query.Where(item => (item.PublishAtUtc == null || item.PublishAtUtc <= now) &&
                                   (item.UnpublishAtUtc == null || item.UnpublishAtUtc > now));
    }

    /// <summary>Small projection for crawlers. Never hydrate prices, photos or availability to enumerate URLs.</summary>
    public async Task<IReadOnlyList<string>> ListPublishedSlugsAsync(string? after, CancellationToken cancellationToken)
    {
        const int batchSize = 2000;
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var items = VisibleItems(db, includeScheduled: false).Where(item => item.Slug != "");
        if (!string.IsNullOrEmpty(after)) items = items.Where(item => string.Compare(item.Slug, after) > 0);
        return await items.OrderBy(item => item.Slug).Select(item => item.Slug).Take(batchSize).ToListAsync(cancellationToken);
    }

    public async Task<StoreItemPage> ListAsync(StoreItemQuery query, CancellationToken cancellationToken = default, bool includeScheduled = false,
        Func<Func<CancellationToken, Task<StoreConditionCounts>>, CancellationToken, Task<StoreConditionCounts>>? unfilteredCountsCache = null,
        Func<Func<CancellationToken, Task<StoreConditionCounts>>, CancellationToken, Task<StoreConditionCounts>>? availableCountsCache = null)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var items = VisibleItems(db, includeScheduled).Matching(query.Search, includeSerials: false);
        var unfiltered = !includeScheduled
            && string.IsNullOrWhiteSpace(query.Search)
            && (query.CategoryIds is null || query.CategoryIds.Count == 0)
            && query.BrandId is null
            && (query.Specs is null || query.Specs.Count == 0)
            && query.MinPrice is null
            && query.MaxPrice is null;
        if (query.CategoryIds is { Count: > 0 } categoryIds)
            items = items.Where(item => item.CategoryId != null && categoryIds.Contains(item.CategoryId.Value));
        if (query.BrandId is Guid brandId) items = items.Where(item => item.BrandId == brandId);
        if (query.Specs is { Count: > 0 } specs)
        {
            var json = JsonSerializer.Serialize(specs);
            items = items.Where(item => EF.Functions.JsonContains(item.Specs, json));
        }
        if (query.InStock is true)
            items = items.Where(StockItemRules.DisplayedInStockFilter);
        else if (query.InStock is false)
            items = items.Where(item => item.MaxDisplayedCount <= 0 || !item.Units.Any(unit => unit.Status == UnitStatus.Available));
        if (query.MinPrice is decimal min) items = items.Where(item => item.Price >= min);
        if (query.MaxPrice is decimal max) items = items.Where(item => item.Price <= max);
        Task<StoreConditionCounts> LoadCountsAsync(CancellationToken ct) =>
            items.GroupBy(item => item.Condition)
                .Select(group => new ConditionCount(group.Key, group.Count()))
                .ToListAsync(ct)
                .ContinueWith(task => new StoreConditionCounts(CountOf(task.Result, StockCondition.New), CountOf(task.Result, StockCondition.Used)),
                    ct, TaskContinuationOptions.OnlyOnRanToCompletion | TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
        var countCache = query.InStock switch { true => availableCountsCache, false => null, null => unfilteredCountsCache };
        var conditionCounts = unfiltered && countCache is not null
            ? await countCache(LoadCountsAsync, cancellationToken)
            : await LoadCountsAsync(cancellationToken);
        var condition = string.IsNullOrWhiteSpace(query.Condition) ? null : StockCondition.Parse(query.Condition);
        var shown = condition is null ? items : items.Where(item => item.Condition == condition);
        var (page, pageSize) = PageRequest.Of(query.Page, query.PageSize, MaxPageSize);
        var total = condition switch
        {
            StockCondition.New => conditionCounts.New,
            StockCondition.Used => conditionCounts.Used,
            _ => conditionCounts.New + conditionCounts.Used
        };
        var skip = (page - 1) * pageSize;
        // A full page from the available prefix is also exactly the page of the combined list.
        // At the sold-out boundary, fall back to one complete ordering rather than merging two snapshots.
        if (unfiltered && query.InStock is null && query.Sort is not (SortPriceAscending or SortPriceDescending)
            && total - skip >= pageSize)
        {
            var prefix = Sorted(shown.Where(StockItemRules.DisplayedInStockFilter), query.Sort, true);
            var available = await ToCardsAsync(db, prefix.Skip(skip).Take(pageSize), cancellationToken);
            if (available.Count == pageSize)
                return new StoreItemPage(available, page, pageSize, total, conditionCounts);
        }
        var cards = total == 0 || skip >= total
            ? []
            : await ToCardsAsync(db, Sorted(shown, query.Sort, query.InStock).Skip(skip).Take(pageSize), cancellationToken);
        return new StoreItemPage(cards, page, pageSize, total, conditionCounts);
    }

    /// <summary>The cards of the published items with these codes (hidden, unscheduled or unknown codes are simply missing).</summary>
    public async Task<IReadOnlyList<StoreItemCard>> GetCardsAsync(IReadOnlyCollection<string> codes, CancellationToken cancellationToken = default,
        bool includeScheduled = false)
    {
        if (codes.Count == 0) return [];
        var wanted = codes.ToArray();
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await ToCardsAsync(db, VisibleItems(db, includeScheduled).Where(item => wanted.Contains(item.Code)), cancellationToken);
    }

    /// <summary>Counts visible stock items that have at least one available unit, grouped by category.</summary>
    public async Task<IReadOnlyDictionary<Guid, int>> GetAvailableCountsByCategoryAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await VisibleItems(db, includeScheduled: false)
            .Where(item => item.CategoryId != null).Where(StockItemRules.DisplayedInStockFilter)
            .GroupBy(item => item.CategoryId!.Value)
            .Select(group => new { CategoryId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(entry => entry.CategoryId, entry => entry.Count, cancellationToken);
    }

    /// <summary>Counts visible stock items that have at least one available unit, grouped by brand.</summary>
    public async Task<IReadOnlyDictionary<Guid, int>> GetAvailableCountsByBrandAsync(CancellationToken cancellationToken = default)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await VisibleItems(db, includeScheduled: false)
            .Where(item => item.BrandId != null).Where(StockItemRules.DisplayedInStockFilter)
            .GroupBy(item => item.BrandId!.Value)
            .Select(group => new { BrandId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(entry => entry.BrandId, entry => entry.Count, cancellationToken);
    }

    /// <summary>
    /// A published item by its slug, a slug it had before a rename, or its old <c>MA-</c> code. The response carries the
    /// current slug; the web app redirects every other key to it.
    /// </summary>
    public async Task<StoreItemDetail> GetAsync(string key, CancellationToken cancellationToken = default, bool includeScheduled = false)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var items = VisibleItems(db, includeScheduled);
        var slug = key.Trim().ToLowerInvariant();
        // Split index lookups so PostgreSQL uses ux_stock_items_code / ux_stock_items_slug directly instead of an OR EXISTS scan,
        // while projecting the available unit count in the same single round-trip.
        // A model written like a code ("MA 6600") has the slug ma-6600, so the code lookup wins first.
        Task<ItemWithAvailability?> FindAsync(IQueryable<StockItem> candidate) =>
            candidate.Select(entry => new ItemWithAvailability(entry, entry.Units.Count(unit => unit.Status == UnitStatus.Available)))
                .FirstOrDefaultAsync(cancellationToken);

        ItemWithAvailability? row = null;
        if (PublicCode.TryNormalize(key, PublicCode.StockItem, out var code))
            row = await FindAsync(items.Where(entry => entry.Code == code));
        row ??= await FindAsync(items.Where(entry => entry.Slug == slug));
        if (row is null)
        {
            var oldItemId = await db.OldSlugs.AsNoTracking()
                .Where(old => old.Slug == slug)
                .Select(old => (Guid?)old.StockItemId)
                .FirstOrDefaultAsync(cancellationToken);
            if (oldItemId is Guid id)
                row = await FindAsync(items.Where(entry => entry.Id == id));
        }
        if (row is null) throw ItemNotFound();
        var item = row.Item;
        var rule = await RuleAsync(cancellationToken);
        var labels = await LabelsAsync(cancellationToken);
        return new StoreItemDetail(item.Code, item.Slug, item.ModelName, item.Condition, item.CategoryId, item.BrandId, item.WarrantyLabel, item.WarrantyMonths,
            item.HasBox, StockItemRules.Prices(item.Price, item.WithBoardExtra, item.AloneExtra),
            StockItemRules.DisplayedAvailable(row.Available, item.MaxDisplayedCount), item.Photos, item.Specs,
            rule.ForItem(item.CategoryId, StockItemRules.OwnPriceOptions(item.OffersAlone, item.OffersWithBoard, item.OffersInBuild)).Names,
            item.Description, item.DescriptionEn,
            PriceLabels: labels.EffectiveForItem(item.CategoryId, item.PriceLabels));
    }

    /// <summary>The per-category price switches (an item's own choice replaces them, <see cref="PriceOptionRule.ForItem"/>) (all on when no source is wired, as in unit tests).</summary>
    private async Task<PriceOptionRule> RuleAsync(CancellationToken cancellationToken) =>
        priceOptions is null ? PriceOptionRule.Open : await priceOptions.LoadAsync(cancellationToken);

    private async Task<PriceLabelRule> LabelsAsync(CancellationToken cancellationToken) =>
        priceLabels is null ? PriceLabelRule.Empty : await priceLabels.LoadAsync(cancellationToken);

    private async Task<List<StoreItemCard>> ToCardsAsync(RetailDbContext db, IQueryable<StockItem> items, CancellationToken cancellationToken)
    {
        var rule = await RuleAsync(cancellationToken);
        var labels = await LabelsAsync(cancellationToken);
        // Project page rows first so PostgreSQL never evaluates correlated unit counts on OFFSET-skipped rows.
        var rows = await items.Select(item => new
        {
            item.Id, item.Code, item.Slug, item.ModelName, item.Condition, item.CategoryId, item.BrandId, item.WarrantyLabel, item.Price, item.WithBoardExtra,
            item.AloneExtra, item.CreatedAtUtc, item.Photos, item.Specs, item.OffersAlone, item.OffersWithBoard, item.OffersInBuild,
            item.MaxDisplayedCount, item.PriceLabels
        }).ToListAsync(cancellationToken);
        if (rows.Count == 0) return [];
        var ids = rows.Select(row => row.Id).ToArray();
        var availableCounts = await db.Units.AsNoTracking()
            .Where(unit => ids.Contains(unit.StockItemId) && unit.Status == UnitStatus.Available)
            .GroupBy(unit => unit.StockItemId)
            .Select(group => new { StockItemId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(entry => entry.StockItemId, entry => entry.Count, cancellationToken);
        return rows.Select(row => new StoreItemCard(row.Code, row.Slug, row.ModelName, row.Condition, row.CategoryId, row.WarrantyLabel,
            StockItemRules.Prices(row.Price, row.WithBoardExtra, row.AloneExtra),
            StockItemRules.DisplayedAvailable(availableCounts.GetValueOrDefault(row.Id), row.MaxDisplayedCount),
            row.Photos.FirstOrDefault()?.ThumbnailStorageKey, row.Photos.Skip(1).FirstOrDefault()?.ThumbnailStorageKey, row.CreatedAtUtc,
            rule.ForItem(row.CategoryId, StockItemRules.OwnPriceOptions(row.OffersAlone, row.OffersWithBoard, row.OffersInBuild)).Names, row.Specs,
            row.BrandId, PriceLabels: labels.EffectiveForItem(row.CategoryId, row.PriceLabels))).ToList();
    }

    /// <summary>Sold-out items stay listed (marked "خلص") but always come after the available ones.</summary>
    private static IQueryable<StockItem> Sorted(IQueryable<StockItem> items, string? sort, bool? inStock = null)
    {
        // When inStock is explicitly filtered, every matching row already shares the same availability flag.
        if (inStock is not null)
        {
            return sort switch
            {
                SortPriceAscending => items.OrderBy(item => item.Price).ThenByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.Id),
                SortPriceDescending => items.OrderByDescending(item => item.Price).ThenByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.Id),
                _ => items.OrderByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.Id)
            };
        }
        var availableFirst = items.OrderByDescending(item => (item.MaxDisplayedCount == null || item.MaxDisplayedCount > 0) && item.Units.Any(unit => unit.Status == UnitStatus.Available));
        return sort switch
        {
            SortPriceAscending => availableFirst.ThenBy(item => item.Price).ThenByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.Id),
            SortPriceDescending => availableFirst.ThenByDescending(item => item.Price).ThenByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.Id),
            _ => availableFirst.ThenByDescending(item => item.CreatedAtUtc).ThenByDescending(item => item.Id)
        };
    }

    private static int CountOf(List<ConditionCount> counts, string condition) =>
        counts.Where(entry => entry.Condition == condition).Select(entry => entry.Count).FirstOrDefault();

    private sealed record ConditionCount(string Condition, int Count);
    private sealed record ItemWithAvailability(StockItem Item, int Available);

    private static RetailException ItemNotFound() => new(404, "The item was not found.");
}
