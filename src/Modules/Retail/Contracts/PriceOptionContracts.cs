using HardwareStore.Common.Domain;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// The sale prices one category offers: alone, with a board (bundle) and inside a build (the three <see cref="OrderPriceOption"/> values).
/// A price that is off is not shown on the website or at the POS, and an online order cannot pick it.
/// </summary>
public sealed record PriceOptionSet(bool Alone = true, bool WithBoard = true, bool InBuild = true)
{
    public static PriceOptionSet All { get; } = new();

    /// <summary>The offered options, in the order shown: alone, with a board, inside a build.</summary>
    public IReadOnlyList<string> Names { get; } = [
        .. Alone ? [OrderPriceOption.Alone] : Array.Empty<string>(),
        .. WithBoard ? [OrderPriceOption.WithBoard] : Array.Empty<string>(),
        .. InBuild ? [OrderPriceOption.InBuild] : Array.Empty<string>()
    ];

    /// <summary>What a customer gets when no option is named: alone when offered, else the next one on.</summary>
    public string Default => Names.Count > 0 ? Names[0] : OrderPriceOption.Alone;

    public bool Allows(string option) => Names.Contains(option);
}

/// <summary>The categories that switch some sale price off (read from Catalog in Host); every other category offers all three.</summary>
public sealed class PriceOptionRule(IReadOnlyDictionary<Guid, PriceOptionSet> restricted)
{
    public static PriceOptionRule Open { get; } = new(new Dictionary<Guid, PriceOptionSet>());

    public PriceOptionSet ForCategory(Guid? categoryId) =>
        categoryId is Guid id && restricted.TryGetValue(id, out var set) ? set : PriceOptionSet.All;

    /// <summary>
    /// What one item offers: the owner's choice for the item when he made one (it replaces the category's switches, so an item may offer a way
    /// its category does not), else its category's (<see cref="StockItemRules.OwnPriceOptions"/>).
    /// </summary>
    public PriceOptionSet ForItem(Guid? categoryId, PriceOptionSet? own) => own ?? ForCategory(categoryId);
}

/// <summary>Where Retail reads the per-category price switches; Host implements it from Catalog (architecture decision 11).</summary>
public interface IPriceOptionSource
{
    Task<PriceOptionRule> LoadAsync(CancellationToken cancellationToken = default);
    Task<PriceOptionRule> LoadFreshAsync(CancellationToken cancellationToken = default) => LoadAsync(cancellationToken);
}

/// <summary>
/// Hierarchical Arabic/English price tier labels (P05-DEC-05):
/// Product (StockItem.PriceLabels) -> Category (leaf -> parent -> root) -> Store (SalesSettings) -> UI Default.
/// </summary>
public sealed class PriceLabelRule(
    PriceTierLabels? storeLabels,
    IReadOnlyDictionary<Guid, IReadOnlyList<PriceTierLabels?>> categoryChains)
{
    public static PriceLabelRule Empty { get; } = new(null, new Dictionary<Guid, IReadOnlyList<PriceTierLabels?>>());

    public PriceLabelResolution.Resolved ResolveForItem(Guid? categoryId, PriceTierLabels? own) =>
        PriceLabelResolution.Resolve(
            storeLabels,
            categoryId is Guid id && categoryChains.TryGetValue(id, out var chain) ? chain : [],
            own);

    public PriceTierLabels? EffectiveForItem(Guid? categoryId, PriceTierLabels? own) =>
        ResolveForItem(categoryId, own).Effective;
}

/// <summary>Where Retail reads Store + Category price tier labels; Host implements it from Storefront + Catalog.</summary>
public interface IPriceLabelSource
{
    Task<PriceLabelRule> LoadAsync(CancellationToken cancellationToken = default);
    Task<PriceLabelRule> LoadFreshAsync(CancellationToken cancellationToken = default) => LoadAsync(cancellationToken);
}
