using HardwareStore.Common.Domain;
using HardwareStore.Modules.Catalog;
using HardwareStore.Modules.Retail;
using HardwareStore.Modules.Storefront;

/// <summary>
/// The sale price switches of every category as Retail needs them (the storefront cards and pages, and the online checkout): a child follows
/// its parent (<see cref="CategoryPriceRules"/>). Only the categories that switch something off are listed; Retail treats every other category
/// as offering all three prices.
/// </summary>
public sealed class CatalogPriceOptionSource(TaxonomyService taxonomy, StoreReadCache? cache = null) : IPriceOptionSource
{
    public Task<PriceOptionRule> LoadAsync(CancellationToken cancellationToken = default) =>
        cache is null ? LoadFreshAsync(cancellationToken) : cache.GetPriceOptionsAsync(LoadFreshAsync, cancellationToken);

    /// <summary>Bypasses the short storefront read cache so checkout and admin always verify live category price switches.</summary>
    public async Task<PriceOptionRule> LoadFreshAsync(CancellationToken cancellationToken = default)
    {
        var effective = CategoryPriceRules.Effective(await taxonomy.GetCategoriesAsync(cancellationToken));
        var restricted = effective
            .Where(entry => entry.Value is { Alone: false } or { WithBoard: false } or { InBuild: false })
            .ToDictionary(entry => entry.Key, entry => new PriceOptionSet(entry.Value.Alone, entry.Value.WithBoard, entry.Value.InBuild));
        return new PriceOptionRule(restricted);
    }
}

/// <summary>
/// Resolves Store + Category hierarchy price tier labels for Retail (P05-DEC-05):
/// Priority is Item -> Category (leaf -> parent -> root) -> Store (SalesSettings) -> UI Default.
/// </summary>
public sealed class StorePriceLabelSource(TaxonomyService taxonomy, StoreSettingsService settings, StoreReadCache? cache = null) : IPriceLabelSource
{
    public Task<PriceLabelRule> LoadAsync(CancellationToken cancellationToken = default) =>
        cache is null ? LoadFreshAsync(cancellationToken) : cache.GetPriceLabelsAsync(LoadFreshAsync, cancellationToken);

    /// <summary>Bypasses the short storefront read cache so admin editing and cart evaluation always see live labels.</summary>
    public async Task<PriceLabelRule> LoadFreshAsync(CancellationToken cancellationToken = default)
    {
        var store = await settings.GetAdminAsync(cancellationToken);
        var sales = store.Sales;
        var storeLabels = new PriceTierLabels(
            sales.PriceAloneLabelAr, sales.PriceAloneLabelEn,
            sales.PriceWithBoardLabelAr, sales.PriceWithBoardLabelEn,
            sales.PriceInBuildLabelAr, sales.PriceInBuildLabelEn);
        if (storeLabels.IsEmpty) storeLabels = null;

        var categories = await taxonomy.GetCategoriesAsync(cancellationToken);
        var byId = categories.ToDictionary(c => c.Id);
        var chains = new Dictionary<Guid, IReadOnlyList<PriceTierLabels?>>(categories.Count);
        foreach (var category in categories)
        {
            var chain = new List<PriceTierLabels?>();
            var visited = new HashSet<Guid>();
            for (var current = category; current is not null && visited.Add(current.Id);
                 current = current.ParentId is Guid pid && byId.TryGetValue(pid, out var parent) ? parent : null)
            {
                chain.Insert(0, ToTierLabels(current.PriceLabels));
            }
            chains[category.Id] = chain;
        }
        return new PriceLabelRule(storeLabels, chains);
    }

    private static PriceTierLabels? ToTierLabels(CategoryPriceLabels? labels) =>
        labels is null || labels.IsEmpty
            ? null
            : new PriceTierLabels(labels.AloneAr, labels.AloneEn, labels.WithBoardAr, labels.WithBoardEn, labels.InBuildAr, labels.InBuildEn);
}
