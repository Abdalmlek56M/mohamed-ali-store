using HardwareStore.Common.Domain;
using Microsoft.EntityFrameworkCore;

namespace HardwareStore.Modules.Retail;

/// <summary>
/// Business report for a date range: sales, refunds, cost of goods, expenses and partner balances.
/// </summary>
public sealed class BusinessReportService(IDbContextFactory<RetailDbContext> contextFactory, TimeZoneInfo businessZone)
{
    internal sealed record CompletedOrderDate
    {
        public required Guid Id { get; init; }
        public required DateTimeOffset BusinessTimeUtc { get; init; }
    }

    internal static IQueryable<CompletedOrderDate> CompletedOrderDates(RetailDbContext db, DateTimeOffset fromUtc, DateTimeOffset toUtc) =>
        db.Orders.AsNoTracking().Where(order => order.Status == OrderStatus.Completed)
            .Select(order => new CompletedOrderDate
            {
                Id = order.Id,
                BusinessTimeUtc = order.Events.Where(e => e.EventType == BusinessReportRules.CompletedEventType).Max(e => (DateTimeOffset?)e.CreatedAtUtc)
                    ?? order.Events.Where(e => e.EventType == BusinessReportRules.DeliveredEventType).Max(e => (DateTimeOffset?)e.CreatedAtUtc)
                    ?? order.CreatedAtUtc
            })
            .Where(order => order.BusinessTimeUtc >= fromUtc && order.BusinessTimeUtc < toUtc);

    public async Task<BusinessReportView> BuildReportAsync(DateOnly from, DateOnly to, CancellationToken cancellationToken = default)
    {
        if (to < from) throw new RetailException(400, "Report end date cannot precede its start date.");
        var (fromUtc, toUtc) = BusinessDay.Range(from, to, businessZone);
        await using var db = await contextFactory.CreateDbContextAsync(cancellationToken);
        var completedOrderIds = CompletedOrderDates(db, fromUtc, toUtc).Select(order => order.Id);
        var orders = await db.Orders.AsNoTracking()
            .Where(order => completedOrderIds.Contains(order.Id))
            .Include(order => order.Items).ThenInclude(item => item.Components)
            .ToListAsync(cancellationToken);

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
        var returnImpacts = await ReadReturnImpactsAsync(db, fromUtc, toUtc, cancellationToken);
        return BusinessReportRules.Summarize(from, to, orders, returnImpacts.Select(item => item.Impact).ToList(),
            expenses, earnings, settlements, openAdjustments);
    }

    public async Task<ExportTable> ExportAsync(DateOnly from, DateOnly to, CancellationToken cancellationToken)
    {
        var report = await BuildReportAsync(from, to, cancellationToken);
        return new ExportTable(
            ["from", "to", "gross sales", "discounts", "refunds", "cost of goods", "item direct expenses",
                "additional direct expenses", "net item profit", "general overhead", "store net result", "partner accrued",
                "partner paid", "partner recoverable", "completed orders", "returns"],
            [[ExportCell.Date(report.From), ExportCell.Date(report.To), ExportCell.Number(report.GrossSales),
                ExportCell.Number(report.Discounts), ExportCell.Number(report.Refunds), ExportCell.Number(report.CostOfGoods),
                ExportCell.Number(report.ItemDirectExpenses), ExportCell.Number(report.AdditionalDirectExpenses),
                ExportCell.Number(report.NetItemProfit), ExportCell.Number(report.GeneralOverhead), ExportCell.Number(report.StoreNetResult),
                ExportCell.Number(report.PartnerAccrued), ExportCell.Number(report.PartnerPaid), ExportCell.Number(report.PartnerRecoverable),
                ExportCell.Number(report.CompletedOrders), ExportCell.Number(report.Returns)]]);
    }

    internal static async Task<IReadOnlyList<(DateTimeOffset InspectedAtUtc, BusinessReportRules.InspectedReturnImpact Impact)>>
        ReadReturnImpactsAsync(RetailDbContext db, DateTimeOffset fromUtc, DateTimeOffset toUtc, CancellationToken cancellationToken)
    {
        var excludedReturnOrders = db.Orders.AsNoTracking().Where(order => order.Status == OrderStatus.Cancelled
            || (order.Status == OrderStatus.Delivered && order.PaymentStatus == PaymentStatus.Refunded
                && order.PaidAmount > 0m && order.RefundedAmount >= order.PaidAmount
                && order.Items.SelectMany(item => item.Components).Any()
                && !order.Items.SelectMany(item => item.Components).Any(component => !db.OrderReturns.Any(entry =>
                    entry.OrderId == order.Id && entry.OrderItemId == component.OrderItemId
                    && entry.UnitId == component.UnitId && entry.Status == ReturnStatus.Inspected))));
        var inspectedReturns = await db.OrderReturns.AsNoTracking()
            .Where(item => item.Status == ReturnStatus.Inspected
                && item.InspectedAtUtc >= fromUtc && item.InspectedAtUtc < toUtc
                && (item.OrderId == null || !excludedReturnOrders.Any(order => order.Id == item.OrderId)))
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

        return inspectedReturns.Select(r =>
        {
            decimal? cost = null;
            if (r.UnitId is Guid unitId)
            {
                if (r.OrderItemId is Guid itemId && componentCosts.TryGetValue((itemId, unitId), out var cCost))
                    cost = cCost;
                else if (unitCosts.TryGetValue(unitId, out var uCost))
                    cost = uCost;
            }
            return (r.InspectedAtUtc!.Value, BusinessReportRules.ComputeReturnImpact(r, cost));
        }).ToList();
    }
}
