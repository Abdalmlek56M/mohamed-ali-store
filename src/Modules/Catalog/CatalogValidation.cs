using HardwareStore.Common.Domain;
using System.Text.RegularExpressions;

namespace HardwareStore.Modules.Catalog;

public sealed partial class CatalogValidationException : AppException
{
    public CatalogValidationException(string field, string message)
        : this(new Dictionary<string, string[]> { [field] = [message] })
    {
    }

    public CatalogValidationException(IReadOnlyDictionary<string, string[]> errors)
        : base(400, "Catalog validation failed.", errors)
    {
    }

    public new IReadOnlyDictionary<string, string[]> Errors => base.Errors!;
}

public sealed class CatalogNotFoundException(string message) : AppException(404, message);

public sealed class CatalogConflictException(string message) : AppException(409, message);

public static partial class CatalogValidation
{
    /// <summary>Rejects an update whose row version is stale (creates, with no id, are not checked).</summary>
    public static void EnsureVersion(int currentVersion, int? requestedVersion, Guid? id)
    {
        if (id is not null && requestedVersion != currentVersion)
            throw new CatalogConflictException("The record was changed by another request.");
    }

    [GeneratedRegex("^[a-z0-9]+(?:-[a-z0-9]+)*$", RegexOptions.CultureInvariant)]
    private static partial Regex SlugPattern();

    public static string Required(string? value, string field, int maxLength)
    {
        var normalized = value?.Trim();
        if (string.IsNullOrWhiteSpace(normalized))
            throw Field(field, $"{field} is required.");
        if (normalized.Length > maxLength)
            throw Field(field, $"{field} must not exceed {maxLength} characters.");
        return normalized;
    }

    public static string? Optional(string? value, string field, int maxLength)
    {
        var normalized = value?.Trim();
        if (string.IsNullOrEmpty(normalized))
            return null;
        if (normalized.Length > maxLength)
            throw Field(field, $"{field} must not exceed {maxLength} characters.");
        return normalized;
    }

    public static string Slug(string? value, int maxLength = 200)
    {
        var normalized = Required(value, "slug", maxLength)
            .ToLowerInvariant()
            .Normalize(System.Text.NormalizationForm.FormKC);
        if (normalized.Length > maxLength)
            throw Field("slug", $"slug must not exceed {maxLength} characters.");
        if (!SlugPattern().IsMatch(normalized))
            throw Field("slug", "Slug must use lowercase letters, numbers, and single hyphens.");
        return normalized;
    }

    public static string? OptionalPublicAssetKey(string? value, string field, string requiredPrefix)
    {
        var normalized = Optional(value, field, 512);
        if (normalized is null)
            return null;
        if (CatalogMediaKeys.IsPrivate(normalized) ||
            normalized.StartsWith(CatalogMediaKeys.SettingsPrefix, StringComparison.OrdinalIgnoreCase) ||
            normalized.StartsWith('/') ||
            normalized.StartsWith('\\') ||
            normalized.Contains('\\') ||
            normalized.Split('/').Any(segment => segment is "" or "." or "..") ||
            !normalized.StartsWith(requiredPrefix, StringComparison.OrdinalIgnoreCase) ||
            !normalized.EndsWith(".webp", StringComparison.OrdinalIgnoreCase))
        {
            throw Field(field, "The media storage key is invalid.");
        }
        return normalized;
    }

    public static decimal NonNegativeMoney(decimal value, string field)
    {
        if (value < 0 || decimal.Round(value, 4) != value)
            throw Field(field, $"{field} must be non-negative with no more than four decimal places.");
        return value;
    }

    private static CatalogValidationException Field(string field, string message) =>
        new(field, message);
}
