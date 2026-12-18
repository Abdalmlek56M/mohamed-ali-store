using HardwareStore.Common.Domain;
using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>Dashboard sales breakdowns over the completed orders of a period.</summary>
internal static class DashboardBreakdowns
{
    private const string Unknown = "Unknown";
    private const int TopCategoryCount = 10;

    private sealed record ComponentRow(Guid? CategoryId, string Condition, decimal Sales, decimal Cost, DateTimeOffset ReceivedAtUtc, Guid OrderId);

    /// <summary>
    /// Completed orders whose immutable business timestamp (<see cref="BusinessReportRules.OrderBusinessTimeUtc"/>)
    /// falls within [from, to] in the store time zone. Never uses mutable UpdatedAtUtc so post-completion returns or
    /// ratings cannot shift historical sales into a later period.
    /// </summary>
    public static async Task<Dictionary<Guid, DateTimeOffset>> CompletedOrderTimesAsync(RetailDbContext db, DateOnly from, DateOnly to,
        TimeZoneInfo zone, CancellationToken cancellationToken)
    {
        var (fromUtc, toUtc) = BusinessDay.Range(from, to, zone);
        var candidates = await db.Orders.AsNoTracking()
            .Where(order => order.Status == OrderStatus.Completed &&
                (order.Events.Any(e => (e.EventType == BusinessReportRules.CompletedEventType || e.EventType == BusinessReportRules.DeliveredEventType)
                    && e.CreatedAtUtc >= fromUtc && e.CreatedAtUtc < toUtc) ||
                 (!order.Events.Any(e => e.EventType == BusinessReportRules.CompletedEventType || e.EventType == BusinessReportRules.DeliveredEventType)
                    && order.CreatedAtUtc >= fromUtc && order.CreatedAtUtc < toUtc)))
            .Select(order => new
            {
                order.Id,
                order.CreatedAtUtc,
                CompletedAt = order.Events
                    .Where(e => e.EventType == BusinessReportRules.CompletedEventType)
                    .OrderByDescending(e => e.CreatedAtUtc)
                    .Select(e => (DateTimeOffset?)e.CreatedAtUtc)
                    .FirstOrDefault(),
                DeliveredAt = order.Events
                    .Where(e => e.EventType == BusinessReportRules.DeliveredEventType)
                    .OrderByDescending(e => e.CreatedAtUtc)
                    .Select(e => (DateTimeOffset?)e.CreatedAtUtc)
                    .FirstOrDefault()
            })
            .ToListAsync(cancellationToken);

        var result = new Dictionary<Guid, DateTimeOffset>(candidates.Count);
        foreach (var row in candidates)
        {
            var businessTime = row.CompletedAt ?? row.DeliveredAt ?? row.CreatedAtUtc;
            if (businessTime >= fromUtc && businessTime < toUtc)
                result[row.Id] = businessTime;
        }
        return result;
    }

    public static IQueryable<StoreOrder> CompletedOrders(RetailDbContext db, IReadOnlyCollection<Guid> orderIds) =>
        db.Orders.AsNoTracking().Where(order => orderIds.Contains(order.Id));

    public static async Task<IReadOnlyList<DashboardSourceRow>> BySourceAsync(IQueryable<StoreOrder> orders,
        Expression<Func<StoreOrder, string?>> key, CancellationToken cancellationToken)
    {
        var rows = await orders.GroupBy(key)
            .Select(group => new { Label = group.Key, Orders = group.Count(), Sales = group.Sum(order => order.Total) })
            .ToListAsync(cancellationToken);
        return rows.GroupBy(row => string.IsNullOrWhiteSpace(row.Label) ? Unknown : row.Label.Trim())
            .Select(group => new DashboardSourceRow(group.Key, group.Sum(row => row.Orders), decimal.Round(group.Sum(row => row.Sales), 2)))
            .OrderByDescending(row => row.Sales).ToList();
    }

    /// <summary>Top categories, new-vs-used and the average days a used unit waited before it sold, from the sold components.</summary>
    public static async Task<(IReadOnlyList<DashboardCategoryRow> Categories, IReadOnlyList<DashboardConditionRow> Conditions, decimal? DaysToSellUsed)>
        ByComponentAsync(RetailDbContext db, IQueryable<StoreOrder> orders, IReadOnlyDictionary<Guid, DateTimeOffset> orderTimes, CancellationToken cancellationToken)
    {
        var rows = await (from component in orders.SelectMany(order => order.Items).SelectMany(item => item.Components)
                          join unit in db.Units on component.UnitId equals unit.Id
                          select new ComponentRow(unit.StockItem.CategoryId, unit.Condition, component.RevenueAmount - component.DiscountAmount,
                              component.CostAmount, unit.ReceivedAtUtc, component.OrderItem.OrderId)).ToListAsync(cancellationToken);
        var categories = rows.GroupBy(row => row.CategoryId).Select(group => CategoryRow(group.Key, group.ToList()))
            .OrderByDescending(row => row.Sales).Take(TopCategoryCount).ToList();
        var conditions = rows.GroupBy(row => row.Condition).Select(group => ConditionRow(group.Key, group.ToList()))
            .OrderByDescending(row => row.Sales).ToList();
        var used = rows.Where(row => row.Condition == StockCondition.Used && orderTimes.ContainsKey(row.OrderId)).ToList();
        decimal? days = used.Count == 0 ? null : decimal.Round((decimal)used.Average(row => (orderTimes[row.OrderId] - row.ReceivedAtUtc).TotalDays), 1);
        return (categories, conditions, days);
    }

    /// <summary>Whole builds, builds sold part by part, and single items (key 0 = single, 1 = whole build, 2 = split parts).</summary>
    public static async Task<DashboardBuildSales> BuildSalesAsync(IQueryable<StoreOrder> orders, CancellationToken cancellationToken)
    {
        var rows = await orders.SelectMany(order => order.Items)
            .GroupBy(item => item.AssemblyId == null ? 0 : item.UnitId == null ? 1 : 2)
            .Select(group => new { Kind = group.Key, Count = group.Count(), Sales = group.Sum(item => item.LineTotal) })
            .ToListAsync(cancellationToken);
        var full = rows.FirstOrDefault(row => row.Kind == 1);
        var split = rows.FirstOrDefault(row => row.Kind == 2);
        var single = rows.FirstOrDefault(row => row.Kind == 0);
        return new DashboardBuildSales(full?.Count ?? 0, decimal.Round(full?.Sales ?? 0, 2), split?.Count ?? 0, decimal.Round(split?.Sales ?? 0, 2),
            single?.Count ?? 0, decimal.Round(single?.Sales ?? 0, 2));
    }

    private static DashboardCategoryRow CategoryRow(Guid? categoryId, List<ComponentRow> rows)
    {
        var (sales, cost, margin, percent) = Totals(rows);
        return new DashboardCategoryRow(categoryId, null, sales, cost, margin, percent);
    }

    private static DashboardConditionRow ConditionRow(string condition, List<ComponentRow> rows)
    {
        var (sales, cost, margin, percent) = Totals(rows);
        return new DashboardConditionRow(condition, sales, cost, margin, percent);
    }

    private static (decimal Sales, decimal Cost, decimal Margin, decimal Percent) Totals(List<ComponentRow> rows)
    {
        var sales = decimal.Round(rows.Sum(row => row.Sales), 2);
        var cost = decimal.Round(rows.Sum(row => row.Cost), 2);
        var margin = decimal.Round(sales - cost, 2);
        return (sales, cost, margin, sales == 0 ? 0 : decimal.Round(margin / sales * 100, 1));
    }
}
