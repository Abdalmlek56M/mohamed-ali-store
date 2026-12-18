using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Business report for a date range: sales, refunds, cost of goods, expenses and partner balances.
/// </summary>
public sealed class BusinessReportService(IDbContextFactory<RetailDbContext> contextFactory, TimeZoneInfo businessZone)
{
    public async Task<BusinessReportView> BuildReportAsync(DateOnly from, DateOnly to, CancellationToken cancellationToken = default)
    {
        if (to < from) throw new RetailException(400, "Report end date cannot precede its start date.");
        var (fromUtc, toUtc) = BusinessDay.Range(from, to, businessZone);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var candidateOrders = await db.Orders.AsNoTracking()
            .Include(order => order.Items).ThenInclude(item => item.Components)
            .Include(order => order.Events)
            .Where(order => order.Status == OrderStatus.Completed &&
                (order.Events.Any(e => (e.EventType == BusinessReportRules.CompletedEventType || e.EventType == BusinessReportRules.DeliveredEventType)
                    && e.CreatedAtUtc >= fromUtc && e.CreatedAtUtc < toUtc) ||
                 (!order.Events.Any(e => e.EventType == BusinessReportRules.CompletedEventType || e.EventType == BusinessReportRules.DeliveredEventType)
                    && order.CreatedAtUtc >= fromUtc && order.CreatedAtUtc < toUtc)))
            .ToListAsync(cancellationToken);
        var orders = candidateOrders
            .Where(order => BusinessReportRules.IsOrderInPeriod(order, fromUtc, toUtc))
            .ToList();

        var expenses = await db.Expenses.AsNoTracking()
            .Where(item => item.ExpenseDate >= from && item.ExpenseDate <= to)
            .ToListAsync(cancellationToken);
        var earnings = await db.PartnerEarnings.AsNoTracking()
            .Where(item => item.CreatedAtUtc >= fromUtc && item.CreatedAtUtc < toUtc)
            .ToListAsync(cancellationToken);
        var settlements = await db.PartnerSettlements.AsNoTracking()
            .Where(item => item.CreatedAtUtc >= fromUtc && item.CreatedAtUtc < toUtc)
            .ToListAsync(cancellationToken);
        var openAdjustments = await db.PartnerAdjustments.AsNoTracking()
            .Where(item => item.Status == AdjustmentStatus.Open)
            .ToListAsync(cancellationToken);
        var inspectedReturns = await db.OrderReturns.AsNoTracking()
            .Where(item => item.Status == ReturnStatus.Inspected && item.InspectedAtUtc >= fromUtc && item.InspectedAtUtc < toUtc)
            .ToListAsync(cancellationToken);

        var restockedOrderItemIds = inspectedReturns
            .Where(r => r.OrderItemId is not null && r.UnitId is not null && BusinessReportRules.IsRestockedCondition(r.InspectionCondition))
            .Select(r => r.OrderItemId!.Value)
            .Distinct()
            .ToList();
        var componentCosts = restockedOrderItemIds.Count == 0
            ? new Dictionary<(Guid OrderItemId, Guid UnitId), decimal>()
            : await db.OrderItemComponents.AsNoTracking()
                .Where(c => restockedOrderItemIds.Contains(c.OrderItemId))
                .ToDictionaryAsync(c => (c.OrderItemId, c.UnitId), c => c.CostAmount, cancellationToken);

        var missingUnitIds = inspectedReturns
            .Where(r => r.UnitId is Guid unitId && BusinessReportRules.IsRestockedCondition(r.InspectionCondition) &&
                (r.OrderItemId is not Guid itemId || !componentCosts.ContainsKey((itemId, unitId))))
            .Select(r => r.UnitId!.Value)
            .Distinct()
            .ToList();
        var unitCosts = missingUnitIds.Count == 0
            ? new Dictionary<Guid, decimal>()
            : await db.Units.AsNoTracking()
                .Where(u => missingUnitIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.AcquisitionCost, cancellationToken);

        var returnImpacts = inspectedReturns.Select(r =>
        {
            decimal? cost = null;
            if (r.UnitId is Guid unitId)
            {
                if (r.OrderItemId is Guid itemId && componentCosts.TryGetValue((itemId, unitId), out var cCost))
                    cost = cCost;
                else if (unitCosts.TryGetValue(unitId, out var uCost))
                    cost = uCost;
            }
            return BusinessReportRules.ComputeReturnImpact(r, cost);
        }).ToList();

        return BusinessReportRules.Summarize(from, to, orders, returnImpacts, expenses, earnings, settlements, openAdjustments);
    }
}
