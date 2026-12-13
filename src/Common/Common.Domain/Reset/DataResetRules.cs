namespace HardwareStore.Common.Domain;

public sealed class DataResetException(int statusCode, string message) : AppException(statusCode, message);

/// <summary>
/// What a module deletes on a data reset, for the sections it owns. Each module runs it in one transaction and
/// touches only explicit tables (never a schema-wide cascade). Returns the number of rows removed.
/// </summary>
public interface IDataResetSource
{
    Task<int> ResetAsync(IReadOnlySet<string> sections, CancellationToken cancellationToken = default);
}

/// <summary>
/// The sections an owner can reset, and the rules for choosing them.
/// Audit logs (<c>audit_entries</c>, <c>audit_days</c>, <c>security_audit_events</c>) are NEVER included and can never be reset.
/// </summary>
public static class DataResetRules
{
    public const string Orders = "orders";
    public const string Stock = "stock";
    public const string Finance = "finance";
    public const string Content = "content";
    public const string Customers = "customers";
    /// <summary>Legacy alias that expands to <c>orders</c> + <c>stock</c> + <c>finance</c>.</summary>
    public const string Business = "business";
    public const string ConfirmText = "RESET";

    public static readonly IReadOnlyList<string> All = [Orders, Stock, Finance, Content, Customers];

    /// <summary>
    /// The distinct, known sections to reset; throws a 400 for an empty or unknown choice, a wrong confirmation,
    /// or selecting stock/customers without orders (because orders and warranties reference them).
    /// </summary>
    public static IReadOnlySet<string> Validate(IReadOnlyCollection<string>? sections, string? confirm)
    {
        if (!string.Equals(confirm, ConfirmText, StringComparison.Ordinal))
            throw new DataResetException(400, $"Type {ConfirmText} to confirm the reset.");
        if (sections is null or { Count: 0 })
            throw new DataResetException(400, "Choose at least one section to reset.");
        var chosen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var raw in sections)
        {
            var section = raw?.Trim().ToLowerInvariant() ?? string.Empty;
            if (section == Business)
            {
                chosen.Add(Orders);
                chosen.Add(Stock);
                chosen.Add(Finance);
                continue;
            }
            if (!All.Contains(section))
                throw new DataResetException(400, "Unknown reset section.");
            chosen.Add(section);
        }
        if (chosen.Contains(Stock) && !chosen.Contains(Orders))
            throw new DataResetException(400, "Resetting stock also needs the orders section, because orders and warranties point to stock units.");
        if (chosen.Contains(Customers) && !chosen.Contains(Orders))
            throw new DataResetException(400, "Resetting customers also needs the orders section, because orders and warranties point to them.");
        return chosen;
    }
}
