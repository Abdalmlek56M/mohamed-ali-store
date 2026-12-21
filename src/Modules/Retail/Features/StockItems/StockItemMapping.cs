using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Maps stock items (with their units loaded) to admin views; sensitive fields follow the caller's permissions.</summary>
internal static class StockItemMapping
{
    public static StockItemAdminView ToAdminView(StockItem item, DateTimeOffset now, bool includeCosts, bool includeSerials,
        IReadOnlyDictionary<Guid, StockBuildRef>? builds = null, PriceOptionRule? priceOptionRule = null, PriceLabelRule? priceLabelRule = null)
    {
        var ownOptions = StockItemRules.OwnPriceOptions(item.OffersAlone, item.OffersWithBoard, item.OffersInBuild);
        var effectiveSet = (priceOptionRule ?? PriceOptionRule.Open).ForItem(item.CategoryId, ownOptions);
        var resolvedLabels = (priceLabelRule ?? PriceLabelRule.Empty).ResolveForItem(item.CategoryId, item.PriceLabels);
        return new StockItemAdminView(
            item.Id, item.Code, item.Condition, item.CategoryId, item.BrandId, item.ProductId, item.ModelName, item.Price, item.WithBoardExtra,
            item.AloneExtra, StockItemRules.Prices(item.Price, item.WithBoardExtra, item.AloneExtra), item.WarrantyLabel,
            item.WarrantyMonths, item.HasBox, item.IsHidden, StockItemRules.IsPublished(item.IsHidden, item.Photos.Count),
            item.InternalNote, item.Specs, item.Photos, item.Units.Count(unit => unit.Status == UnitStatus.Available),
            Math.Max(0, (int)(now - item.CreatedAtUtc).TotalDays), item.CreatedAtUtc, item.RowVersion,
            item.Units.OrderBy(unit => unit.ReceivedAtUtc).ThenBy(unit => unit.Id)
                .Select(unit => new StockUnitView(unit.Id, unit.Status, unit.Condition, includeSerials ? unit.SerialNumber : null,
                    includeCosts ? unit.AcquisitionCost : null, includeCosts ? unit.PartnerPercentOverride : null, includeCosts ? unit.PartnerId : null,
                    unit.AssemblyId, unit.ReceivedAtUtc, unit.RowVersion,
                    unit.AssemblyId is Guid assemblyId && builds is not null && builds.TryGetValue(assemblyId, out var build) ? build : null,
                    unit.ExcludedFromStockValue)).ToList(),
            ownOptions is { } own ? new ItemPriceOptions(own.Alone, own.WithBoard, own.InBuild) : null,
            item.ExcludedFromStockValue, item.Description, item.DescriptionEn, item.PublishAtUtc, item.UnpublishAtUtc, item.MaxDisplayedCount,
            new ItemPriceOptions(effectiveSet.Alone, effectiveSet.WithBoard, effectiveSet.InBuild),
            ownOptions is null,
            item.PriceLabels is { IsEmpty: false } ? item.PriceLabels : null,
            resolvedLabels.Inherited,
            resolvedLabels.Effective,
            resolvedLabels.Source);
    }

    /// <summary>The builds the units of these items sit in, by build id (one query).</summary>
    public static async Task<Dictionary<Guid, StockBuildRef>> BuildsOfAsync(RetailDbContext db, IEnumerable<StockItem> items, CancellationToken cancellationToken)
    {
        var ids = items.SelectMany(item => item.Units).Select(unit => unit.AssemblyId).OfType<Guid>().Distinct().ToList();
        if (ids.Count == 0) return [];
        var rows = await db.Assemblies.AsNoTracking().Where(build => ids.Contains(build.Id))
            .Select(build => new { build.Id, build.Code, build.Name, build.Status }).ToListAsync(cancellationToken);
        return rows.ToDictionary(row => row.Id, row => new StockBuildRef(row.Code, row.Name, row.Status));
    }
}
