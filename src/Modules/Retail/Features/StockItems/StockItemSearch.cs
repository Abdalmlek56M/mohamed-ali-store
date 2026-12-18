using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Search box for stock items, shared by the back office and the storefront: a public code ("ma-142") or any
/// spelling of a model ("rtx3060", "RTX 3060"). Serial numbers are matched only where the caller may see them.
/// A text like "rx 580" is both a possible code and a model, so both are matched.
/// </summary>
internal static class StockItemSearch
{
    public static IQueryable<StockItem> Matching(this IQueryable<StockItem> query, string? search, bool includeSerials)
    {
        if (string.IsNullOrWhiteSpace(search)) return query;
        var key = ModelName.Key(search);
        // ModelName.Key keeps letters and digits only, so '%'/'_' wildcards can never enter pattern.
        var pattern = key.Length > 0 ? $"%{key}%" : null;
        var isCode = PublicCode.TryNormalize(search, PublicCode.StockItem, out var code);
        var serialLower = includeSerials ? search.Trim().ToLowerInvariant() : string.Empty;

        // Branch in C# so PostgreSQL receives clean predicates without parameterized false-OR arms,
        // enabling Bitmap Index Scan on ix_stock_items_model_key_trgm and ux_stock_items_code.
        if (includeSerials && serialLower.Length > 0)
        {
            if (isCode && pattern is not null)
                return query.Where(item => item.Code == code || EF.Functions.Like(item.ModelKey, pattern)
                    || item.Units.Any(unit => unit.SerialNumber != null && unit.SerialNumber.ToLower() == serialLower));
            if (isCode)
                return query.Where(item => item.Code == code
                    || item.Units.Any(unit => unit.SerialNumber != null && unit.SerialNumber.ToLower() == serialLower));
            if (pattern is not null)
                return query.Where(item => EF.Functions.Like(item.ModelKey, pattern)
                    || item.Units.Any(unit => unit.SerialNumber != null && unit.SerialNumber.ToLower() == serialLower));
            return query.Where(item => item.Units.Any(unit => unit.SerialNumber != null && unit.SerialNumber.ToLower() == serialLower));
        }

        if (isCode && pattern is not null)
            return query.Where(item => item.Code == code || EF.Functions.Like(item.ModelKey, pattern));
        if (isCode)
            return query.Where(item => item.Code == code);
        if (pattern is not null)
            return query.Where(item => EF.Functions.Like(item.ModelKey, pattern));
        return query.Where(_ => false);
    }
}
