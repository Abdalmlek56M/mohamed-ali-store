using HardwareStore.Common.Domain;
using HardwareStore.Common.Infrastructure.Reset;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Storefront;

/// <summary>
/// The Storefront part of the selective reset. "orders": customer requests &amp; notifications. "stock": favourites.
/// "content": articles, FAQs, banners and offers. "customers": favourites &amp; notifications.
/// Kept: store settings and policies.
/// </summary>
public sealed class StorefrontDataReset(IDbContextFactory<StorefrontDbContext> contextFactory) : IDataResetSource
{
    private static readonly string[] OrderTables = ["customer_requests", "customer_notifications"];
    private static readonly string[] ContentTables = ["content_article_revisions", "content_articles", "content_faqs", "store_banners", "offer_items", "offers"];

    public async Task<int> ResetAsync(IReadOnlySet<string> sections, CancellationToken cancellationToken = default)
    {
        var tables = new HashSet<string>(StringComparer.Ordinal);
        if (sections.Contains(DataResetRules.Orders))
            foreach (var t in OrderTables) tables.Add(t);
        if (sections.Contains(DataResetRules.Stock))
            tables.Add("favourites");
        if (sections.Contains(DataResetRules.Content))
            foreach (var t in ContentTables) tables.Add(t);
        if (sections.Contains(DataResetRules.Customers))
        {
            tables.Add("favourites");
            tables.Add("customer_notifications");
        }
        if (tables.Count == 0) return 0;
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        return await TableReset.DeleteAllAsync(db, tables.ToArray(), cancellationToken);
    }
}
