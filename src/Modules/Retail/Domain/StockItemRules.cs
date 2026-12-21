using System.Linq.Expressions;
using HardwareStore.Common.Domain;

namespace HardwareStore.Modules.Retail;

/// <summary>Customer-facing condition of a stock item: only "جديد" (New) or "مستعمل" (Used).</summary>
public static class StockCondition
{
    public const string New = "New";
    public const string Used = "Used";

    public static string Parse(string? value) => value?.Trim() switch
    {
        New => New,
        Used => Used,
        _ => throw new RetailException(400, "Condition must be New or Used.")
    };
}

/// <summary>Price shown for each way of buying the item (business §3 "سعر حسب طريقة البيع").</summary>
public sealed record StockItemPrices(decimal InBuild, decimal WithBoard, decimal Alone);

/// <summary>Stock item rules: how intake lines become items, context prices, and what may be published.</summary>
public static class StockItemRules
{
    public const int MinPhotosToPublish = 3;
    public const int MaxPhotos = 12;
    public const int MaxSpecs = 40;
    public const int MaxInternalNoteLength = 1000;
    public const int MaxDescriptionLength = 4000;
    public const int MaxQuantity = 1000;
    public const int MaxSerialLength = 64;

    /// <summary>Shown on the storefront only when not hidden and it has at least three photos.</summary>
    public static bool IsPublished(bool isHidden, int photoCount) => !isHidden && photoCount >= MinPhotosToPublish;

    /// <summary>The same rule as <see cref="IsPublished"/>, for database queries (uses the generated photo count).</summary>
    public static readonly Expression<Func<StockItem, bool>> PublishedFilter = item => !item.IsHidden && item.PhotoCount >= MinPhotosToPublish;

    /// <summary>True when at least one unit is available and not held back from public display by <see cref="StockItem.MaxDisplayedCount"/>.</summary>
    public static readonly Expression<Func<StockItem, bool>> DisplayedInStockFilter =
        item => (item.MaxDisplayedCount == null || item.MaxDisplayedCount > 0) && item.Units.Any(unit => unit.Status == UnitStatus.Available);

    /// <summary>Publicly shown and online-orderable quantity, capped by <paramref name="maxDisplayedCount"/> when set.</summary>
    public static int DisplayedAvailable(int actualAvailable, int? maxDisplayedCount) =>
        maxDisplayedCount is { } cap ? Math.Max(0, Math.Min(actualAvailable, cap)) : actualAvailable;

    public static void ValidateMaxDisplayedCount(int? maxDisplayedCount)
    {
        if (maxDisplayedCount is < 0)
            throw new RetailException(400, "Max displayed count cannot be negative.");
    }

    /// <summary>
    /// How many units each new item gets for an intake line: a used line of 3 pieces is three items
    /// of one unit each (each piece has its own page); a new line of 3 pieces is one lot of three units.
    /// </summary>
    /// <summary>
    /// The item a new piece of the same model copies its data from: the newest one with photos, else the newest one.
    /// <paramref name="newestFirst"/> holds items of one model, newest first.
    /// </summary>
    public static StockItemTemplate PickTemplate(IEnumerable<StockItemTemplate> newestFirst)
    {
        var items = newestFirst.ToList();
        return items.FirstOrDefault(item => item.PhotoCount > 0) ?? items[0];
    }

    public static IReadOnlyList<int> UnitsPerItem(string condition, int quantity)
    {
        if (quantity is < 1 or > MaxQuantity) throw new RetailException(400, $"Quantity must be between 1 and {MaxQuantity}.");
        return condition == StockCondition.Used ? Enumerable.Repeat(1, quantity).ToList() : [quantity];
    }

    /// <summary>Base price is the in-build price; "with board" and "alone" add optional extras.</summary>
    public static StockItemPrices Prices(decimal price, decimal? withBoardExtra, decimal? aloneExtra) =>
        new(price, price + (withBoardExtra ?? 0m), price + (aloneExtra ?? 0m));

    public static void ValidatePrices(decimal price, decimal? withBoardExtra, decimal? aloneExtra)
    {
        if (price < 0 || withBoardExtra < 0 || aloneExtra < 0)
            throw new RetailException(400, "Prices and price extras cannot be negative.");
    }

    /// <summary>
    /// The sale prices the owner chose for the item itself (the three switches together), or null when he did not: the item then follows its
    /// category (<see cref="PriceOptionRule.ForItem"/>).
    /// </summary>
    public static PriceOptionSet? OwnPriceOptions(bool? alone, bool? withBoard, bool? inBuild) =>
        alone is bool a && withBoard is bool b && inBuild is bool c ? new PriceOptionSet(a, b, c) : null;

    /// <summary>An item's own choice must keep at least one way to sell it; null (follow the category) is always allowed.</summary>
    public static void ValidatePriceOptions(ItemPriceOptions? options)
    {
        if (options is { Alone: false, WithBoard: false, InBuild: false })
            throw new RetailException(400, NoPriceOption, new Dictionary<string, string[]> { ["priceOptions"] = [NoPriceOption] });
    }

    private const string NoPriceOption = "Choose at least one way to sell the item.";

    /// <summary>P05-DEC-05: validates optional product-level Arabic/English price tier labels; returns null when all fields are empty (revert to inherited).</summary>
    public static PriceTierLabels? CleanPriceLabels(PriceTierLabels? labels)
    {
        if (labels is null) return null;
        var cleaned = new PriceTierLabels(
            CleanPriceLabel(labels.AloneAr, "priceLabels.aloneAr"),
            CleanPriceLabel(labels.AloneEn, "priceLabels.aloneEn"),
            CleanPriceLabel(labels.WithBoardAr, "priceLabels.withBoardAr"),
            CleanPriceLabel(labels.WithBoardEn, "priceLabels.withBoardEn"),
            CleanPriceLabel(labels.InBuildAr, "priceLabels.inBuildAr"),
            CleanPriceLabel(labels.InBuildEn, "priceLabels.inBuildEn"));
        return cleaned.IsEmpty ? null : cleaned;
    }

    private static string? CleanPriceLabel(string? value, string field)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var text = value.Trim().Normalize(System.Text.NormalizationForm.FormC);
        if (text.Length > PriceTierLabels.MaxLength)
            throw new RetailException(400, "Price label must be at most 60 characters.", new Dictionary<string, string[]> { [field] = ["Price label must be at most 60 characters."] });
        if (text.Contains('<') || text.Contains('>') || text.Any(char.IsControl))
            throw new RetailException(400, "Price label must be plain text.", new Dictionary<string, string[]> { [field] = ["Price label must be plain text."] });
        return text;
    }

    public static void ValidateWarranty(string? label, int? months)
    {
        if (label?.Length > 64) throw new RetailException(400, "The warranty label is too long.");
        if (months is < 1 or > 120) throw new RetailException(400, "Warranty months must be between 1 and 120.");
    }

    public static string? CleanNote(string? note)
    {
        var clean = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        if (clean?.Length > MaxInternalNoteLength) throw new RetailException(400, "The internal note is too long.");
        return clean;
    }

    /// <summary>A store description: optional, trimmed, one kind of line break; <paramref name="field"/> names it in the error.</summary>
    public static string? CleanDescription(string? text, string field)
    {
        var clean = string.IsNullOrWhiteSpace(text) ? null : text.ReplaceLineEndings("\n").Trim();
        if (clean?.Length > MaxDescriptionLength)
            throw new RetailException(400, DescriptionTooLong, new Dictionary<string, string[]> { [field] = [DescriptionTooLong] });
        return clean;
    }

    private const string DescriptionTooLong = "The description is too long.";

    public static string CleanModelName(string? modelName)
    {
        var clean = string.IsNullOrWhiteSpace(modelName) ? string.Empty : ModelName.Clean(modelName);
        if (clean.Length == 0 || ModelName.Key(clean).Length == 0)
            throw new RetailException(400, "A model name is required.");
        if (clean.Length > ModelName.MaxLength) throw new RetailException(400, "The model name is too long.");
        return clean;
    }

    /// <summary>Specs are optional key/value pairs; empty values are dropped, never required.</summary>
    public static Dictionary<string, string> CleanSpecs(IReadOnlyDictionary<string, string>? specs)
    {
        var clean = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (key, value) in specs ?? new Dictionary<string, string>())
        {
            if (string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(value)) continue;
            var cleanKey = key.Trim();
            var cleanValue = value.Trim();
            if (cleanKey.Length > 64 || cleanValue.Length > 200)
                throw new RetailException(400, "A spec name or value is too long.");
            clean[cleanKey] = cleanValue;
        }
        if (clean.Count > MaxSpecs) throw new RetailException(400, $"An item can have at most {MaxSpecs} specs.");
        return clean;
    }

    /// <summary>Stable key identifying whether two <c>New</c> receipt lines belong to the exact same storefront lot.</summary>
    public static string? NewLotSignature(ReceiptLine line)
    {
        if (StockCondition.Parse(line.Condition) != StockCondition.New) return null;
        var specs = CleanSpecs(line.Specs);
        var specsKey = string.Join("|", specs.OrderBy(kv => kv.Key, StringComparer.Ordinal).Select(kv => $"{kv.Key}={kv.Value}"));
        var modelKey = ModelName.Key(CleanModelName(line.ModelName));
        var warranty = line.WarrantyLabel?.Trim() ?? string.Empty;
        var note = CleanNote(line.InternalNote) ?? string.Empty;
        return $"{modelKey}\u001f{line.CategoryId}\u001f{line.BrandId}\u001f{line.ProductId}\u001f{line.Price}\u001f{line.WithBoardExtra}\u001f{line.AloneExtra}\u001f{warranty}\u001f{line.WarrantyMonths}\u001f{line.HasBox}\u001f{line.IsHidden}\u001f{note}\u001f{specsKey}";
    }
}
