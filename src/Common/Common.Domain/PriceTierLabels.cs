namespace HardwareStore.Common.Domain;

/// <summary>
/// Customizable Arabic and English display labels for the three sale price tiers (Alone, WithBoard, InBuild).
/// Changing display labels NEVER alters the underlying commercial rules (Alone, WithBoard 1:1 board rule, InBuild CPU+BOARD rule).
/// </summary>
public sealed record PriceTierLabels(
    string? AloneAr = null,
    string? AloneEn = null,
    string? WithBoardAr = null,
    string? WithBoardEn = null,
    string? InBuildAr = null,
    string? InBuildEn = null)
{
    public const int MaxLength = 60;

    public bool IsEmpty =>
        string.IsNullOrWhiteSpace(AloneAr) && string.IsNullOrWhiteSpace(AloneEn) &&
        string.IsNullOrWhiteSpace(WithBoardAr) && string.IsNullOrWhiteSpace(WithBoardEn) &&
        string.IsNullOrWhiteSpace(InBuildAr) && string.IsNullOrWhiteSpace(InBuildEn);
}

/// <summary>Where an item's effective price labels came from (P05-DEC-05).</summary>
public static class PriceConfigSource
{
    public const string Item = "Item";
    public const string Category = "Category";
    public const string Store = "Store";
    public const string Default = "Default";
}

/// <summary>
/// Pure hierarchical resolution for price-tier labels (P05-DEC-05):
/// Priority is Item -> Category (leaf -> parent -> root) -> Store -> null (built-in UI default).
/// Explicit blank/null at any level cleanly inherits from the next level down.
/// </summary>
public static class PriceLabelResolution
{
    public sealed record Resolved(
        PriceTierLabels? Effective,
        PriceTierLabels? Inherited,
        string Source);

    public static PriceTierLabels? Merge(params PriceTierLabels?[] layersLowestToHighest)
    {
        string? aloneAr = null, aloneEn = null, withBoardAr = null, withBoardEn = null, inBuildAr = null, inBuildEn = null;
        foreach (var layer in layersLowestToHighest)
        {
            if (layer is null) continue;
            if (!string.IsNullOrWhiteSpace(layer.AloneAr)) aloneAr = layer.AloneAr.Trim();
            if (!string.IsNullOrWhiteSpace(layer.AloneEn)) aloneEn = layer.AloneEn.Trim();
            if (!string.IsNullOrWhiteSpace(layer.WithBoardAr)) withBoardAr = layer.WithBoardAr.Trim();
            if (!string.IsNullOrWhiteSpace(layer.WithBoardEn)) withBoardEn = layer.WithBoardEn.Trim();
            if (!string.IsNullOrWhiteSpace(layer.InBuildAr)) inBuildAr = layer.InBuildAr.Trim();
            if (!string.IsNullOrWhiteSpace(layer.InBuildEn)) inBuildEn = layer.InBuildEn.Trim();
        }
        var merged = new PriceTierLabels(aloneAr, aloneEn, withBoardAr, withBoardEn, inBuildAr, inBuildEn);
        return merged.IsEmpty ? null : merged;
    }

    /// <summary>
    /// Resolves effective and inherited labels for an item given store defaults, the category chain (root to leaf), and optional item overrides.
    /// </summary>
    public static Resolved Resolve(
        PriceTierLabels? storeLabels,
        IReadOnlyList<PriceTierLabels?> categoryChainRootToLeaf,
        PriceTierLabels? itemLabels)
    {
        var categoryMerged = Merge(categoryChainRootToLeaf.ToArray());
        var inherited = Merge(storeLabels, categoryMerged);
        var cleanItem = itemLabels is not null && !itemLabels.IsEmpty ? Merge(itemLabels) : null;
        var effective = Merge(inherited, cleanItem);

        var source = cleanItem is not null
            ? PriceConfigSource.Item
            : categoryMerged is not null
                ? PriceConfigSource.Category
                : storeLabels is not null && !storeLabels.IsEmpty
                    ? PriceConfigSource.Store
                    : PriceConfigSource.Default;

        return new Resolved(effective, inherited, source);
    }
}
