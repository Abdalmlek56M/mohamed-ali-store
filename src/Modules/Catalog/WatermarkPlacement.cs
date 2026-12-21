namespace HardwareStore.Modules.Catalog;

public readonly record struct WatermarkRect(int X, int Y, int Width, int Height);

/// <summary>Where the watermark logo goes on an image of a given size: pure math, no imaging library.</summary>
public static class WatermarkPlacement
{
    private const double MarginShare = 0.03;

    /// <summary>Logo width is <paramref name="sizePercent"/> of the image width (aspect kept, never taller than the image); the margin is 3% of the shorter side.</summary>
    public static WatermarkRect Compute(
        int imageWidth, int imageHeight, int logoWidth, int logoHeight, string position, int sizePercent)
    {
        if (imageWidth <= 0 || imageHeight <= 0 || logoWidth <= 0 || logoHeight <= 0)
            throw new ArgumentOutOfRangeException(nameof(imageWidth), "Image and logo sizes must be positive.");
        var width = Math.Max(1, (int)Math.Round(imageWidth * sizePercent / 100.0));
        var height = Math.Max(1, (int)Math.Round(width * (double)logoHeight / logoWidth));
        if (height > imageHeight)
        {
            width = Math.Max(1, (int)Math.Round(width * (double)imageHeight / height));
            height = imageHeight;
        }
        var margin = (int)Math.Round(Math.Min(imageWidth, imageHeight) * MarginShare);
        var right = Math.Max(0, imageWidth - width - margin);
        var bottom = Math.Max(0, imageHeight - height - margin);
        return position switch
        {
            "TopLeft" => new WatermarkRect(margin, margin, width, height),
            "TopRight" => new WatermarkRect(right, margin, width, height),
            "BottomLeft" => new WatermarkRect(margin, bottom, width, height),
            "BottomRight" => new WatermarkRect(right, bottom, width, height),
            "Center" => new WatermarkRect((imageWidth - width) / 2, (imageHeight - height) / 2, width, height),
            _ => throw new ArgumentOutOfRangeException(nameof(position), position, "Unknown watermark position.")
        };
    }
}

/// <summary>Logical media buckets separating commercial product photos from site assets and private uploads (R2-ready).</summary>
public enum CatalogMediaCategory
{
    Unknown = 0,
    Product = 1,
    ProductOriginal = 2,
    Banner = 3,
    Logo = 4,
    Category = 5,
    Brand = 6,
    Content = 7,
    Avatar = 8,
    Private = 9
}

/// <summary>Storage key areas and category boundaries across public catalog media, site assets, and private files.</summary>
public static class CatalogMediaKeys
{
    public const string ProductsPrefix = "products/";
    public const string BannersPrefix = "banners/";
    public const string CategoriesPrefix = "categories/";
    public const string BrandsPrefix = "brands/";
    public const string ContentPrefix = "content/";
    public const string AvatarsPrefix = "avatars/";
    public const string PrivatePrefix = "private/";
    public const string SettingsPrefix = "settings/";

    public static bool IsPrivate(string storageKey) => storageKey.StartsWith(PrivatePrefix, StringComparison.OrdinalIgnoreCase);

    public static CatalogMediaCategory Classify(string? storageKey)
    {
        if (string.IsNullOrWhiteSpace(storageKey))
            return CatalogMediaCategory.Unknown;
        var key = storageKey.Trim();
        if (key.StartsWith(PrivatePrefix, StringComparison.OrdinalIgnoreCase))
            return CatalogMediaCategory.Private;
        if (key.StartsWith(ProductsPrefix, StringComparison.OrdinalIgnoreCase))
            return key.EndsWith(".original", StringComparison.OrdinalIgnoreCase)
                ? CatalogMediaCategory.ProductOriginal
                : CatalogMediaCategory.Product;
        if (key.StartsWith(BannersPrefix, StringComparison.OrdinalIgnoreCase))
            return CatalogMediaCategory.Banner;
        if (key.StartsWith(SettingsPrefix, StringComparison.OrdinalIgnoreCase))
            return CatalogMediaCategory.Logo;
        if (key.StartsWith(CategoriesPrefix, StringComparison.OrdinalIgnoreCase))
            return CatalogMediaCategory.Category;
        if (key.StartsWith(BrandsPrefix, StringComparison.OrdinalIgnoreCase))
            return CatalogMediaCategory.Brand;
        if (key.StartsWith(ContentPrefix, StringComparison.OrdinalIgnoreCase))
            return CatalogMediaCategory.Content;
        if (key.StartsWith(AvatarsPrefix, StringComparison.OrdinalIgnoreCase))
            return CatalogMediaCategory.Avatar;
        return CatalogMediaCategory.Unknown;
    }

    public static bool IsProductMedia(string? storageKey) =>
        Classify(storageKey) is CatalogMediaCategory.Product or CatalogMediaCategory.ProductOriginal;

    public static bool IsPublicWebp(string? storageKey) =>
        !string.IsNullOrWhiteSpace(storageKey) &&
        storageKey.EndsWith(".webp", StringComparison.OrdinalIgnoreCase) &&
        !storageKey.Contains('\\') &&
        !storageKey.Contains('%') &&
        !storageKey.Split('/').Any(segment => segment is "" or "." or "..") &&
        Classify(storageKey) is not (CatalogMediaCategory.Private or CatalogMediaCategory.ProductOriginal or CatalogMediaCategory.Unknown);

    /// <summary>The key of the untouched upload kept next to a stored image (<c>x.webp</c> becomes <c>x.original</c>).</summary>
    public static string OriginalKeyFor(string storageKey) =>
        TryGetOriginalKey(storageKey, out var originalKey)
            ? originalKey
            : throw new CatalogValidationException("storageKey", "Catalog media keys must end with .webp.");

    public static bool TryGetOriginalKey(string? storageKey, out string originalKey)
    {
        if (!string.IsNullOrWhiteSpace(storageKey) && storageKey.EndsWith(".webp", StringComparison.OrdinalIgnoreCase))
        {
            originalKey = storageKey[..^5] + ".original";
            return true;
        }
        originalKey = string.Empty;
        return false;
    }

    public static bool TryGetWebpKeyForOriginal(string? storageKey, out string webpKey)
    {
        if (!string.IsNullOrWhiteSpace(storageKey) && storageKey.EndsWith(".original", StringComparison.OrdinalIgnoreCase))
        {
            webpKey = storageKey[..^9] + ".webp";
            return true;
        }
        webpKey = string.Empty;
        return false;
    }
}
