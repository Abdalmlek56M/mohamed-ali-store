using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Shareable price quote for the website: prices the lines like an online order (published items and builds at the shown price)
/// without creating anything. It carries no invoice number and no customer data.
/// </summary>
public sealed class QuoteService(IDbContextFactory<RetailDbContext> contextFactory, TimeProvider timeProvider)
{
    public async Task<QuoteView> QuoteAsync(QuoteRequest request, BuildPriceRule? buildPrice, CancellationToken cancellationToken = default,
        PriceOptionRule? priceOptions = null, Func<Guid, Guid?, AppliedOfferSnapshot?>? offerForStockItem = null,
        Func<Guid, AppliedOfferSnapshot?>? offerForAssembly = null)
    {
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().ToUniversalTime();
        var items = await OrderDrafting.PriceLinesAsync(db, request.Items, OrderChannel.Online, buildPrice, cancellationToken, now,
            priceOptions, offerForStockItem: offerForStockItem, offerForAssembly: offerForAssembly);
        var stockIds = items.Where(item => item.AssemblyId is null).Select(item => item.StockItemId!.Value).Distinct().ToList();
        var buildIds = items.Where(item => item.AssemblyId is not null).Select(item => item.AssemblyId!.Value).Distinct().ToList();
        var builds = buildIds.Count == 0
            ? new Dictionary<Guid, Assembly>()
            : await db.Assemblies.AsNoTracking().WithUnits().Where(a => buildIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, cancellationToken);
        var plannedStockIds = builds.Values
            .Where(a => a.StockMode == AssemblyStockMode.DisplayOnly)
            .SelectMany(a => a.PlannedParts)
            .Where(p => p.StockItemId is not null)
            .Select(p => p.StockItemId!.Value)
            .Distinct()
            .ToList();
        var allStockIds = stockIds.Concat(plannedStockIds).Distinct().ToList();
        var stockById = allStockIds.Count == 0
            ? new Dictionary<Guid, StockItem>()
            : await db.StockItems.AsNoTracking().Where(item => allStockIds.Contains(item.Id)).ToDictionaryAsync(item => item.Id, cancellationToken);
        var lines = items.Select(item => item.AssemblyId is Guid buildId
            ? Line(item, null, PartsOf(builds[buildId], stockById))
            : Line(item, stockById[item.StockItemId!.Value].Condition, [])).ToList();
        var single = buildIds.Count == 1 && items.Count == 1 ? builds[buildIds[0]] : null;
        return new QuoteView(single is null ? null : items[0].Name, single?.Usage, lines, lines.Sum(line => line.LineTotal), now);
    }

    private static IReadOnlyList<QuotePartView> PartsOf(Assembly build, Dictionary<Guid, StockItem> stockById)
    {
        if (build.StockMode == AssemblyStockMode.DisplayOnly)
        {
            return build.PlannedParts
                .Select(part =>
                {
                    var stock = part.StockItemId is Guid id && stockById.TryGetValue(id, out var found) ? found : null;
                    var code = stock?.Code ?? part.StockItemCode ?? string.Empty;
                    var condition = stock?.Condition ?? StockCondition.New;
                    var price = part.Price ?? (stock is not null ? AssemblyEditing.AlonePrice(stock) : 0m);
                    return new QuotePartView(code, part.Name, condition, price);
                })
                .OrderBy(part => part.Code, StringComparer.Ordinal)
                .ToList();
        }
        return build.Units.OrderBy(link => link.Unit.StockItem.Code, StringComparer.Ordinal).Select(Part).ToList();
    }

    private static QuoteLineView Line(OrderItem item, string? condition, IReadOnlyList<QuotePartView> parts) =>
        new(item.Code, item.Name, condition, item.Quantity, item.OfferUnitPrice ?? item.UnitPrice,
            decimal.Round(item.LineTotal - item.DiscountAmount, 2), parts,
            item.OriginalUnitPrice, item.OfferUnitPrice, item.OfferDiscountAmount, item.OfferId);

    private static QuotePartView Part(AssemblyUnit link) => new(link.Unit.StockItem.Code, link.Unit.Name, link.Unit.Condition, link.PartPrice);
}
